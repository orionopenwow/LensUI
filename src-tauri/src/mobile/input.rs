//! Pointer and keyboard input from a phone, through Windows' `SendInput` (the same call the
//! on-screen keyboard uses). Windows itself keeps this out of administrator windows, the sign-in
//! screen and the UAC prompt (UIPI and the secure desktop), so a phone can never reach those.
//!
//! Every press is tracked (`Held`) so a dropped connection never leaves a button or modifier
//! stuck down: `release_all` runs when a phone disconnects.
// Unit tests don't run the input calls (see mobile::handle), so some are unused there.
#![cfg_attr(test, allow(dead_code))]

use super::proto::{Button, Key, Mods};

#[derive(Debug, Default, Clone, PartialEq)]
pub struct Held {
    pub buttons: Vec<Button>,
}

impl Held {
    pub fn press(&mut self, b: Button, down: bool) {
        self.buttons.retain(|x| *x != b);
        if down {
            self.buttons.push(b);
        }
    }
}

/// Modifier VKs in press order (released in reverse).
pub fn mod_vks(m: Mods) -> Vec<u16> {
    let mut v = Vec::new();
    if m.ctrl {
        v.push(0x11);
    }
    if m.alt {
        v.push(0x12);
    }
    if m.shift {
        v.push(0x10);
    }
    if m.win {
        v.push(0x5B);
    }
    v
}

/// The VK for a key (letters A–Z are 0x41.., digits 0x30..).
pub fn key_vk(k: Key) -> u16 {
    match k {
        Key::Named(vk) => vk,
        Key::Char(c) => c.to_ascii_uppercase() as u16,
    }
}

/// Keys that Windows treats as "extended" (arrows, Home/End, Page Up/Down, Delete).
pub fn extended(vk: u16) -> bool {
    matches!(vk, 0x21..=0x28 | 0x2D | 0x2E | 0x5B)
}

#[cfg(windows)]
mod win {
    use super::*;
    use windows::Win32::UI::Input::KeyboardAndMouse::*;

    fn mouse(flags: MOUSE_EVENT_FLAGS, dx: i32, dy: i32, data: i32) -> INPUT {
        INPUT { r#type: INPUT_MOUSE, Anonymous: INPUT_0 { mi: MOUSEINPUT { dx, dy, mouseData: data as u32, dwFlags: flags, time: 0, dwExtraInfo: 0 } } }
    }

    fn key(vk: u16, up: bool) -> INPUT {
        let mut flags = KEYBD_EVENT_FLAGS::default();
        if up {
            flags |= KEYEVENTF_KEYUP;
        }
        if extended(vk) {
            flags |= KEYEVENTF_EXTENDEDKEY;
        }
        INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: VIRTUAL_KEY(vk), wScan: 0, dwFlags: flags, time: 0, dwExtraInfo: 0 } } }
    }

    pub fn send(inputs: &[INPUT]) -> bool {
        if inputs.is_empty() {
            return true;
        }
        unsafe { SendInput(inputs, std::mem::size_of::<INPUT>() as i32) as usize == inputs.len() }
    }

    pub fn move_by(dx: i32, dy: i32) -> bool {
        send(&[mouse(MOUSEEVENTF_MOVE, dx, dy, 0)])
    }

    fn flags(b: Button, down: bool) -> MOUSE_EVENT_FLAGS {
        match (b, down) {
            (Button::Left, true) => MOUSEEVENTF_LEFTDOWN,
            (Button::Left, false) => MOUSEEVENTF_LEFTUP,
            (Button::Right, true) => MOUSEEVENTF_RIGHTDOWN,
            (Button::Right, false) => MOUSEEVENTF_RIGHTUP,
            (Button::Middle, true) => MOUSEEVENTF_MIDDLEDOWN,
            (Button::Middle, false) => MOUSEEVENTF_MIDDLEUP,
        }
    }

    pub fn button(b: Button, down: bool) -> bool {
        send(&[mouse(flags(b, down), 0, 0, 0)])
    }

    pub fn click(b: Button) -> bool {
        send(&[mouse(flags(b, true), 0, 0, 0), mouse(flags(b, false), 0, 0, 0)])
    }

    pub fn scroll(dx: i32, dy: i32) -> bool {
        let mut v = Vec::new();
        if dy != 0 {
            v.push(mouse(MOUSEEVENTF_WHEEL, 0, 0, dy));
        }
        if dx != 0 {
            v.push(mouse(MOUSEEVENTF_HWHEEL, 0, 0, dx));
        }
        send(&v)
    }

    pub fn combo(vk: u16, mods: &[u16]) -> bool {
        let mut v: Vec<INPUT> = mods.iter().map(|m| key(*m, false)).collect();
        v.push(key(vk, false));
        v.push(key(vk, true));
        v.extend(mods.iter().rev().map(|m| key(*m, true)));
        send(&v)
    }

    pub fn media_key(vk: u16) -> bool {
        send(&[key(vk, false), key(vk, true)])
    }
}

/// Moves the pointer by a relative amount (Windows applies the person's pointer speed).
pub fn move_by(dx: i32, dy: i32) -> bool {
    #[cfg(windows)]
    return win::move_by(dx, dy);
    #[cfg(not(windows))]
    {
        let _ = (dx, dy);
        false
    }
}

pub fn button(held: &mut Held, b: Button, down: bool) -> bool {
    held.press(b, down);
    #[cfg(windows)]
    return win::button(b, down);
    #[cfg(not(windows))]
    false
}

pub fn click(b: Button) -> bool {
    #[cfg(windows)]
    return win::click(b);
    #[cfg(not(windows))]
    {
        let _ = b;
        false
    }
}

/// The phone sends pixels; a wheel notch is 120. Small moves still scroll smoothly in apps that
/// take high-resolution wheel input.
pub fn scroll(dx: i32, dy: i32) -> bool {
    #[cfg(windows)]
    return win::scroll(dx * 4, dy * 4);
    #[cfg(not(windows))]
    {
        let _ = (dx, dy);
        false
    }
}

pub fn key(k: Key, m: Mods) -> bool {
    #[cfg(windows)]
    return win::combo(key_vk(k), &mod_vks(m));
    #[cfg(not(windows))]
    {
        let _ = (k, m);
        false
    }
}

/// Volume up/down and mute as the keyboard's media keys (Windows shows its own volume flyout).
pub fn media_key(name: &str) -> bool {
    let vk = match name {
        "mute" => 0xAD,
        "vol_down" => 0xAE,
        "vol_up" => 0xAF,
        _ => return false,
    };
    #[cfg(windows)]
    return win::media_key(vk);
    #[cfg(not(windows))]
    {
        let _ = vk;
        false
    }
}

pub fn text(s: &str) -> bool {
    crate::voice::winops::type_text(s).is_ok()
}

/// Lets go of everything this phone was holding.
pub fn release_all(held: &mut Held) {
    for b in std::mem::take(&mut held.buttons) {
        #[cfg(windows)]
        let _ = win::button(b, false);
        #[cfg(not(windows))]
        let _ = b;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn modifiers_and_keys() {
        assert_eq!(mod_vks(Mods { ctrl: true, shift: true, ..Default::default() }), vec![0x11, 0x10]);
        assert_eq!(key_vk(Key::Char('v')), 0x56);
        assert_eq!(key_vk(Key::Char('7')), 0x37);
        assert!(extended(0x25));
        assert!(!extended(0x0D));
    }

    #[test]
    fn held_buttons_are_tracked_for_release() {
        let mut h = Held::default();
        h.press(Button::Left, true);
        h.press(Button::Left, true);
        h.press(Button::Right, true);
        h.press(Button::Right, false);
        assert_eq!(h.buttons, vec![Button::Left]);
        release_all(&mut h);
        assert!(h.buttons.is_empty());
    }
}
