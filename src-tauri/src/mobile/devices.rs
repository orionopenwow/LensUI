//! Paired phones, remembered so a phone reconnects without a new QR code. Stored in
//! `%APPDATA%\LensUI\mobile_devices.bin`, sealed with DPAPI (only this Windows user on this PC
//! can read it; `clip::seal`). Each phone has its own random 32-byte key; removing a phone
//! deletes its key, and the phone is refused from then on.

use serde::{Deserialize, Serialize};

pub const MAX_DEVICES: usize = 8;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Device {
    /// 16 hex characters, random; also in the phone's saved address.
    pub id: String,
    pub name: String,
    /// The phone's key, hex (never shown, logged or sent anywhere).
    pub key: String,
    pub added_ms: u64,
    pub last_seen_ms: u64,
}

impl Device {
    pub fn key_bytes(&self) -> Option<[u8; 32]> {
        if self.key.len() != 64 {
            return None;
        }
        let mut k = [0u8; 32];
        for (i, b) in k.iter_mut().enumerate() {
            *b = u8::from_str_radix(&self.key[i * 2..i * 2 + 2], 16).ok()?;
        }
        Some(k)
    }
}

/// What Settings shows about a phone (no key).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInfo {
    pub id: String,
    pub name: String,
    pub added_ms: u64,
    pub last_seen_ms: u64,
    pub connected: bool,
}

#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
pub struct Store {
    pub devices: Vec<Device>,
}

impl Store {
    pub fn find(&self, id: &str) -> Option<&Device> {
        self.devices.iter().find(|d| d.id == id)
    }

    /// Adds a phone; the oldest-seen one goes when the list is full.
    pub fn add(&mut self, d: Device) {
        self.devices.retain(|x| x.id != d.id);
        if self.devices.len() >= MAX_DEVICES {
            if let Some(i) = self.devices.iter().enumerate().min_by_key(|(_, x)| x.last_seen_ms).map(|(i, _)| i) {
                self.devices.remove(i);
            }
        }
        self.devices.push(d);
    }

    pub fn remove(&mut self, id: &str) -> bool {
        let n = self.devices.len();
        self.devices.retain(|x| x.id != id);
        n != self.devices.len()
    }

    pub fn seen(&mut self, id: &str, name: &str, now: u64) {
        if let Some(d) = self.devices.iter_mut().find(|d| d.id == id) {
            d.last_seen_ms = now;
            if !name.is_empty() {
                d.name = name.to_string();
            }
        }
    }
}

fn path() -> std::path::PathBuf {
    crate::config::config_dir().join("mobile_devices.bin")
}

pub fn load() -> Store {
    let Ok(data) = std::fs::read(path()) else { return Store::default() };
    let sealer = crate::clip::seal::platform_sealer();
    crate::clip::seal::open(sealer.as_ref(), &data).ok().and_then(|p| serde_json::from_slice(&p).ok()).unwrap_or_default()
}

pub fn save(s: &Store) -> Result<(), String> {
    let plain = serde_json::to_vec(s).map_err(|e| e.to_string())?;
    let sealer = crate::clip::seal::platform_sealer();
    let sealed = crate::clip::seal::seal(sealer.as_ref(), &plain)?;
    let p = path();
    if let Some(dir) = p.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let tmp = p.with_extension("tmp");
    std::fs::write(&tmp, sealed).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &p).map_err(|e| e.to_string())
}

/// Removes the file (Remove all Lens changes, or "Forget every phone").
pub fn wipe() {
    let _ = std::fs::remove_file(path());
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dev(id: &str, seen: u64) -> Device {
        Device { id: id.into(), name: "Pixel".into(), key: "ab".repeat(32), added_ms: 0, last_seen_ms: seen }
    }

    #[test]
    fn keys_round_trip_and_bad_keys_are_refused() {
        assert_eq!(dev("a", 0).key_bytes(), Some([0xab; 32]));
        let mut d = dev("a", 0);
        d.key = "zz".repeat(32);
        assert_eq!(d.key_bytes(), None);
        d.key = "ab".into();
        assert_eq!(d.key_bytes(), None);
    }

    #[test]
    fn full_list_drops_the_least_recently_seen() {
        let mut s = Store::default();
        for i in 0..MAX_DEVICES {
            s.add(dev(&format!("d{}", i), 100 + i as u64));
        }
        s.seen("d0", "Pixel 8", 999);
        s.add(dev("new", 1000));
        assert_eq!(s.devices.len(), MAX_DEVICES);
        assert!(s.find("d0").is_some());
        assert!(s.find("d1").is_none());
        assert_eq!(s.find("d0").unwrap().name, "Pixel 8");
        assert!(s.remove("new"));
        assert!(!s.remove("new"));
    }
}
