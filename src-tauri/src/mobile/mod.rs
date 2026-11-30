//! Lens Mobile: your phone as a trackpad, keyboard, media remote, app launcher and game
//! controller for this PC, from a web page Lens serves on your home network. No app store, no
//! account, nothing through the internet. Off by default (docs/MOBILE.md).
//!
//! Security, honestly:
//! * **Off until you turn it on** in Settings › Lens Mobile. While it's on, a phone icon shows in
//!   the Top Bar with the number of connected phones, and one click turns it off.
//! * **Pairing by QR code.** The code holds `http://<this PC>:<port>/#p=<id>.<key>`: a random id
//!   and a random 32-byte key from the OS. The key is in the URL *fragment*, which browsers never
//!   send, so it never crosses the network. A code works for one phone and for 5 minutes.
//! * **Every message is sealed** (ChaCha20-Poly1305, `seal.rs`) with that phone's key, bound to a
//!   fresh challenge per connection and a counter that only goes up. Someone else on your Wi-Fi
//!   can see that a phone is talking to Lens, but can't read what you type or send commands, and
//!   can't replay a recorded message. Remote Mouse's 2021 flaws (unauthenticated commands,
//!   replayed packets) are exactly what this rules out.
//! * What it does not protect against: someone who controls your network *and* can change the
//!   page while your phone loads it (an active attack). The page is served over plain HTTP,
//!   because a home network has no certificate Lens could use. HTTPS is planned.
//! * Only private IPv4 addresses on this PC's /24 are answered; the Host header must be this PC's
//!   address (no DNS rebinding) and the WebSocket's Origin must be this page; requests are
//!   rate-limited and wrong keys block a device for 5 minutes (shared `music::remote` helpers).
//! * A phone can only do what `proto.rs` lists. No files, no settings, no shell commands. Windows
//!   keeps `SendInput` out of administrator windows, the sign-in screen and UAC prompts.
//! * "What phones can do": **Everything** (trackpad and keyboard too) or **Media, apps and games**.
//! * Remembered phones are sealed with DPAPI in `%APPDATA%\LensUI\mobile_devices.bin`; remove one
//!   in Settings and it's refused from then on. Held buttons are released when a phone drops.
//! * Lens never adds a firewall rule. Windows may ask once whether Lens may use the network:
//!   allow Private networks only.

pub mod devices;
pub mod input;
pub mod proto;
pub mod seal;
pub mod ws;

use crate::music::remote::{lan_address, random_token, token_eq, RateLimiter};

/// Private address on this PC's /24, and not this PC itself (the end-to-end test, which runs the
/// browser on the same machine, is the one exception).
fn peer_allowed(local: Ipv4Addr, peer: IpAddr) -> bool {
    crate::music::remote::peer_allowed(local, peer) || (cfg!(test) && peer == IpAddr::V4(local))
}
use proto::{Cmd, Level};
use serde::{Deserialize, Serialize};
use std::io::{Read, Write};
use std::net::{IpAddr, Ipv4Addr, TcpStream};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

pub const DEFAULT_PORT: u16 = 43121;
pub const EVENT: &str = "lens://mobile";
pub const EVENT_PAD: &str = "lens://mobile/pad";
pub const MAX_CONNECTIONS: usize = 4;
/// A QR code is good for this long.
pub const PAIR_TTL_MS: u64 = 5 * 60_000;
/// Messages per phone per second before extra ones are dropped (a trackpad sends ~120).
pub const MSG_PER_SEC: u32 = 400;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MobileConfig {
    /// Lens Mobile is serving. Off by default.
    pub enabled: bool,
    /// "full" (trackpad and keyboard too) or "remote" (media, apps, slides and games).
    pub level: String,
}

impl Default for MobileConfig {
    fn default() -> Self {
        MobileConfig { enabled: false, level: "full".into() }
    }
}

/// What Settings and the Top Bar show.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MobileInfo {
    pub on: bool,
    /// The QR code's address while a code is waiting.
    pub pair_url: Option<String>,
    /// When the code stops working (Unix ms).
    pub pair_expires_ms: Option<u64>,
    pub address: String,
    pub level: String,
    pub devices: Vec<devices::DeviceInfo>,
    pub connected: usize,
    pub note: Option<String>,
}

struct Pending {
    id: String,
    key: [u8; 32],
    expires_ms: u64,
}

struct Conn {
    serial: u64,
    device: String,
    name: String,
    /// Plaintext JSON to seal and send to this phone.
    tx: mpsc::Sender<String>,
}

struct Hub {
    local: Ipv4Addr,
    port: u16,
    pending: Option<Pending>,
    store: devices::Store,
    conns: Vec<Conn>,
    level: Level,
    limiter: RateLimiter,
}

static RUNNING: AtomicBool = AtomicBool::new(false);
static STOP: AtomicBool = AtomicBool::new(false);
static SERIAL: AtomicU64 = AtomicU64::new(1);
static HUB: Mutex<Option<Hub>> = Mutex::new(None);
static APP: OnceLock<AppHandle> = OnceLock::new();
static NOTE: Mutex<Option<String>> = Mutex::new(None);

fn now_ms() -> u64 {
    crate::music::now_unix_ms()
}

fn hub<R>(f: impl FnOnce(&mut Hub) -> R) -> Option<R> {
    HUB.lock().ok().and_then(|mut g| g.as_mut().map(f))
}

pub fn is_running() -> bool {
    RUNNING.load(Ordering::SeqCst)
}

pub fn info() -> MobileInfo {
    let note = NOTE.lock().ok().and_then(|g| g.clone());
    let level = crate::config::load_config().mobile.level;
    hub(|h| {
        let now = now_ms();
        let pend = h.pending.as_ref().filter(|p| p.expires_ms > now);
        MobileInfo {
            on: true,
            pair_url: pend.map(|p| format!("http://{}:{}/#p={}.{}", h.local, h.port, p.id, seal::b64url(&p.key))),
            pair_expires_ms: pend.map(|p| p.expires_ms),
            address: format!("{}:{}", h.local, h.port),
            level: h.level.as_str().into(),
            devices: h
                .store
                .devices
                .iter()
                .map(|d| devices::DeviceInfo { id: d.id.clone(), name: d.name.clone(), added_ms: d.added_ms, last_seen_ms: d.last_seen_ms, connected: h.conns.iter().any(|c| c.device == d.id) })
                .collect(),
            connected: h.conns.len(),
            note: None,
        }
    })
    .unwrap_or_else(|| MobileInfo {
        on: false,
        pair_url: None,
        pair_expires_ms: None,
        address: String::new(),
        level: level.clone(),
        devices: devices::load()
            .devices
            .into_iter()
            .map(|d| devices::DeviceInfo { id: d.id, name: d.name, added_ms: d.added_ms, last_seen_ms: d.last_seen_ms, connected: false })
            .collect(),
        connected: 0,
        note,
    })
}

fn emit_info() {
    emit(EVENT, serde_json::to_value(info()).unwrap_or_default());
}

/// Tells Lens's windows. Not in unit tests: reaching Tauri's emit from a test pulls the webview
/// code into the test binary, which then needs the app manifest to start
/// (STATUS_ENTRYPOINT_NOT_FOUND, see app::renderer).
fn emit(event: &str, payload: serde_json::Value) {
    #[cfg(not(test))]
    if let Some(app) = APP.get() {
        let _ = app.emit(event, payload);
    }
    #[cfg(test)]
    let _ = (event, payload);
}

fn random_bytes32() -> Result<[u8; 32], String> {
    let hex = random_token()?;
    let mut k = [0u8; 32];
    for (i, b) in k.iter_mut().enumerate() {
        *b = u8::from_str_radix(&hex[i * 2..i * 2 + 2], 16).map_err(|e| e.to_string())?;
    }
    Ok(k)
}

/// Starts serving. Returns what Settings shows.
pub fn start(app: &AppHandle, level: &str) -> Result<MobileInfo, String> {
    let _ = APP.set(app.clone());
    start_core(level)
}

fn start_core(level: &str) -> Result<MobileInfo, String> {
    if is_running() {
        return Ok(info());
    }
    // The end-to-end test runs where there's no home network: it names an address to use.
    #[cfg(test)]
    let lan_address = || std::env::var("LENS_MOBILE_TEST_ADDR").ok().and_then(|a| a.parse().ok()).or_else(lan_address);
    let local = lan_address().ok_or("This PC isn't on a home network (no private IPv4 address), so Lens Mobile can't start. Connect to Wi-Fi or Ethernet at home and try again.")?;
    let listener = std::net::TcpListener::bind((local, DEFAULT_PORT))
        .or_else(|_| std::net::TcpListener::bind((local, 0)))
        .map_err(|_| "Couldn't open a port for Lens Mobile.".to_string())?;
    let port = listener.local_addr().map(|a| a.port()).unwrap_or(DEFAULT_PORT);
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    if let Ok(mut g) = HUB.lock() {
        *g = Some(Hub { local, port, pending: None, store: devices::load(), conns: Vec::new(), level: Level::parse(level), limiter: RateLimiter::default() });
    }
    if let Ok(mut n) = NOTE.lock() {
        *n = None;
    }
    STOP.store(false, Ordering::SeqCst);
    RUNNING.store(true, Ordering::SeqCst);
    std::thread::Builder::new()
        .name("lens-mobile".into())
        .spawn(move || {
            while !STOP.load(Ordering::SeqCst) {
                match listener.accept() {
                    Ok((stream, peer)) => {
                        let ip = peer.ip();
                        let _ = std::thread::Builder::new().name("lens-mobile-conn".into()).spawn(move || serve(stream, ip));
                    }
                    Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(120)),
                    Err(_) => std::thread::sleep(Duration::from_millis(500)),
                }
            }
            if let Ok(mut g) = HUB.lock() {
                *g = None;
            }
            RUNNING.store(false, Ordering::SeqCst);
            emit_info();
        })
        .map_err(|e| e.to_string())?;
    std::thread::Builder::new().name("lens-mobile-push".into()).spawn(pusher).ok();
    emit_info();
    Ok(info())
}

/// Stops serving; every phone is disconnected (their held buttons are released).
pub fn stop() {
    STOP.store(true, Ordering::SeqCst);
    hub(|h| {
        for c in &h.conns {
            let _ = c.tx.send(r#"{"t":"bye","text":"Lens Mobile was turned off on your PC"}"#.into());
        }
    });
}

/// A new QR code (replaces any waiting one).
pub fn new_pairing() -> Result<MobileInfo, String> {
    if !is_running() {
        return Err("Turn on Lens Mobile first.".into());
    }
    let key = random_bytes32()?;
    let id = random_token()?[..16].to_string();
    hub(|h| h.pending = Some(Pending { id, key, expires_ms: now_ms() + PAIR_TTL_MS }));
    emit_info();
    Ok(info())
}

pub fn cancel_pairing() {
    hub(|h| h.pending = None);
    emit_info();
}

/// Forgets a phone: its key is deleted and, if it's connected, it's disconnected.
pub fn remove_device(id: &str) -> Result<MobileInfo, String> {
    let mut store = if is_running() { hub(|h| h.store.clone()).unwrap_or_default() } else { devices::load() };
    store.remove(id);
    devices::save(&store)?;
    hub(|h| {
        h.store = store.clone();
        for c in h.conns.iter().filter(|c| c.device == id) {
            let _ = c.tx.send(r#"{"t":"bye","text":"Your PC removed this phone","forget":true}"#.into());
        }
    });
    emit_info();
    Ok(info())
}

pub fn set_level(level: &str) {
    let l = Level::parse(level);
    hub(|h| {
        h.level = l;
        for c in &h.conns {
            let _ = c.tx.send(format!(r#"{{"t":"level","level":"{}"}}"#, l.as_str()));
        }
    });
    emit_info();
}

/// Sends a message to every connected phone (the Arcade's scores, for example).
pub fn broadcast(json: &str) {
    hub(|h| {
        for c in &h.conns {
            let _ = c.tx.send(json.to_string());
        }
    });
}

/// Sends to one phone by its connection number (the Arcade's player number).
pub fn send_to(serial: u64, json: &str) {
    hub(|h| {
        if let Some(c) = h.conns.iter().find(|c| c.serial == serial) {
            let _ = c.tx.send(json.to_string());
        }
    });
}

// ------------------------------------------------------------------------------- HTTP

#[derive(Debug, Default, Clone, PartialEq)]
pub struct Head {
    pub method: String,
    pub path: String,
    pub query: String,
    pub host: String,
    pub origin: String,
    pub upgrade: bool,
    pub ws_key: String,
}

pub fn parse_head(head: &str) -> Option<Head> {
    if head.len() > 8 * 1024 {
        return None;
    }
    let mut lines = head.split("\r\n");
    let mut first = lines.next()?.split(' ');
    let method = first.next()?.to_string();
    let target = first.next()?;
    if !first.next()?.starts_with("HTTP/1.") || !target.starts_with('/') {
        return None;
    }
    let (path, query) = target.split_once('?').unwrap_or((target, ""));
    let mut h = Head { method, path: path.into(), query: query.into(), ..Default::default() };
    for line in lines {
        let Some((k, v)) = line.split_once(':') else { continue };
        let v = v.trim();
        match k.trim().to_ascii_lowercase().as_str() {
            "host" => h.host = v.into(),
            "origin" => h.origin = v.into(),
            "upgrade" => h.upgrade = v.eq_ignore_ascii_case("websocket"),
            "sec-websocket-key" => h.ws_key = v.into(),
            _ => {}
        }
    }
    Some(h)
}

pub const PAGE_HTML: &str = include_str!("page/index.html");
pub const PAGE_CSS: &str = include_str!("page/mobile.css");
pub const PAGE_JS: &str = include_str!("page/mobile.js");
pub const SEAL_JS: &str = include_str!("page/seal.js");
pub const ICON_SVG: &str = include_str!("page/icon.svg");
pub const MANIFEST: &str = include_str!("page/manifest.json");

/// The static files (anyone on the home network may load the page; it holds no secrets and
/// does nothing without a key).
pub fn static_file(path: &str) -> Option<(&'static str, &'static str)> {
    Some(match path {
        "/" | "/index.html" => ("text/html; charset=utf-8", PAGE_HTML),
        "/mobile.css" => ("text/css; charset=utf-8", PAGE_CSS),
        "/mobile.js" => ("text/javascript; charset=utf-8", PAGE_JS),
        "/seal.js" => ("text/javascript; charset=utf-8", SEAL_JS),
        "/icon.svg" => ("image/svg+xml", ICON_SVG),
        "/manifest.json" => ("application/manifest+json", MANIFEST),
        _ => return None,
    })
}

pub fn http_response(status: u16, ctype: &str, body: &[u8], host: &str) -> Vec<u8> {
    let reason = match status {
        200 => "OK",
        400 => "Bad Request",
        403 => "Forbidden",
        404 => "Not Found",
        429 => "Too Many Requests",
        _ => "Error",
    };
    let mut out = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Type: {ctype}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nX-Frame-Options: DENY\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nContent-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src ws://{host}; manifest-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'\r\nConnection: close\r\n\r\n",
        body.len()
    )
    .into_bytes();
    out.extend_from_slice(body);
    out
}

/// The request checks that come before anything else: who's asking, and for which address.
pub fn gate(local: Ipv4Addr, port: u16, peer: IpAddr, h: &Head) -> Result<(), (u16, &'static str)> {
    if !peer_allowed(local, peer) {
        return Err((403, "Lens Mobile only answers phones on the same home network as this PC."));
    }
    if h.host != format!("{}:{}", local, port) {
        return Err((400, "Open the address Lens shows."));
    }
    if h.upgrade {
        if h.path != "/ws" || h.ws_key.is_empty() {
            return Err((400, "Not a Lens Mobile connection."));
        }
        if h.origin != format!("http://{}:{}", local, port) {
            return Err((403, "Lens Mobile only talks to its own page."));
        }
    } else if h.method != "GET" {
        return Err((400, "Not allowed."));
    }
    Ok(())
}

fn serve(mut stream: TcpStream, peer: IpAddr) {
    let _ = stream.set_nonblocking(false);
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(5)));
    let Some((local, port, blocked)) = hub(|h| (h.local, h.port, h.limiter.blocked(peer, now_ms()) || !h.limiter.allow(peer, now_ms()))) else { return };
    if !peer_allowed(local, peer) || blocked {
        return;
    }
    let mut buf = Vec::with_capacity(1024);
    let mut chunk = [0u8; 2048];
    let end = loop {
        match stream.read(&mut chunk) {
            Ok(0) | Err(_) => return,
            Ok(n) => buf.extend_from_slice(&chunk[..n]),
        }
        if let Some(i) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            break i;
        }
        if buf.len() > 8 * 1024 {
            return;
        }
    };
    let Ok(text) = std::str::from_utf8(&buf[..end]) else { return };
    let Some(head) = parse_head(text) else { return };
    let host = format!("{}:{}", local, port);
    if let Err((code, msg)) = gate(local, port, peer, &head) {
        let _ = stream.write_all(&http_response(code, "text/plain; charset=utf-8", msg.as_bytes(), &host));
        return;
    }
    if !head.upgrade {
        let resp = match static_file(&head.path) {
            Some((ct, body)) => http_response(200, ct, body.as_bytes(), &host),
            None => http_response(404, "text/plain; charset=utf-8", b"Not found.", &host),
        };
        let _ = stream.write_all(&resp);
        return;
    }
    let device = crate::music::remote::form_value(&head.query, "d").unwrap_or_default();
    let answer = format!("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {}\r\n\r\n", ws::accept_key(&head.ws_key));
    if stream.write_all(answer.as_bytes()).is_err() {
        return;
    }
    let leftover = buf[end + 4..].to_vec();
    session(stream, peer, device, leftover);
}

// ------------------------------------------------------------------------------- a phone's session

struct Link {
    stream: TcpStream,
    key: [u8; 32],
    aad: [u8; 16],
    send_ctr: u64,
}

impl Link {
    fn send(&mut self, json: &str) -> bool {
        let f = seal::frame(&self.key, seal::PC_TO_PHONE, self.send_ctr, json.as_bytes(), &self.aad);
        self.send_ctr += 1;
        self.stream.write_all(&ws::encode(ws::Op::Binary, &f)).is_ok()
    }
}

fn pc_name() -> String {
    std::env::var("COMPUTERNAME").unwrap_or_else(|_| "Your PC".into())
}

fn session(mut stream: TcpStream, peer: IpAddr, device: String, mut buf: Vec<u8>) {
    let challenge = match random_bytes32() {
        Ok(b) => {
            let mut c = [0u8; 16];
            c.copy_from_slice(&b[..16]);
            c
        }
        Err(_) => return,
    };
    let hexc: String = challenge.iter().map(|b| format!("{:02x}", b)).collect();
    let hello = format!(r#"{{"t":"challenge","c":"{}","pc":{}}}"#, hexc, serde_json::to_string(&pc_name()).unwrap_or_default());
    if stream.write_all(&ws::encode(ws::Op::Text, hello.as_bytes())).is_err() {
        return;
    }
    // Which key: a remembered phone, or the waiting QR code.
    let found = hub(|h| {
        if let Some(d) = h.store.find(&device) {
            return d.key_bytes().map(|k| (k, false));
        }
        match &h.pending {
            Some(p) if token_eq(&p.id, &device) && p.expires_ms > now_ms() => Some((p.key, true)),
            _ => None,
        }
    })
    .flatten();
    let Some((key, pairing)) = found else {
        hub(|h| h.limiter.fail(peer, now_ms()));
        let _ = stream.write_all(&ws::encode(ws::Op::Text, br#"{"t":"refused","why":"unknown"}"#));
        let _ = stream.write_all(&ws::close(4001));
        return;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(40)));
    let mut link = Link { stream, key, aad: challenge, send_ctr: 0 };
    let (tx, rx) = mpsc::channel::<String>();
    let serial = SERIAL.fetch_add(1, Ordering::SeqCst);
    let mut authed = false;
    let mut last_ctr: i64 = -1;
    let mut held = input::Held::default();
    let mut win = (now_ms(), 0u32);
    let mut last_rx = now_ms();
    let mut chunk = [0u8; 8192];
    let hello_deadline = now_ms() + 10_000;
    'outer: loop {
        if STOP.load(Ordering::SeqCst) {
            let _ = link.send(r#"{"t":"bye","text":"Lens Mobile was turned off on your PC"}"#);
            let _ = link.stream.write_all(&ws::close(4002));
            break;
        }
        if !authed && now_ms() > hello_deadline {
            break;
        }
        // Silence for 45 s (the page pings every 15 s): the phone is gone.
        if now_ms().saturating_sub(last_rx) > 45_000 {
            break;
        }
        while let Ok(msg) = rx.try_recv() {
            let bye = msg.contains(r#""t":"bye""#);
            if !link.send(&msg) {
                break 'outer;
            }
            if bye {
                let _ = link.stream.write_all(&ws::close(if msg.contains("forget") { 4001 } else { 4002 }));
                break 'outer;
            }
        }
        match link.stream.read(&mut chunk) {
            Ok(0) => break,
            Ok(n) => buf.extend_from_slice(&chunk[..n]),
            Err(e) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) => {}
            Err(_) => break,
        }
        loop {
            match ws::parse(&buf) {
                ws::Parse::More => break,
                ws::Parse::Bad(_) => break 'outer,
                ws::Parse::Frame(f, used) => {
                    buf.drain(..used);
                    last_rx = now_ms();
                    match f.op {
                        ws::Op::Close => break 'outer,
                        ws::Op::Ping => {
                            let _ = link.stream.write_all(&ws::encode(ws::Op::Pong, &f.payload));
                        }
                        ws::Op::Pong | ws::Op::Text => {}
                        ws::Op::Binary => {
                            let Some((ctr, plain)) = seal::unframe(&key, seal::PHONE_TO_PC, &f.payload, &challenge) else {
                                hub(|h| h.limiter.fail(peer, now_ms()));
                                if !authed {
                                    // An old or copied key (a photo of a used QR code, say).
                                    let _ = link.stream.write_all(&ws::encode(ws::Op::Text, br#"{"t":"refused","why":"unknown"}"#));
                                    let _ = link.stream.write_all(&ws::close(4001));
                                }
                                break 'outer;
                            };
                            if (ctr as i64) <= last_ctr {
                                break 'outer;
                            }
                            last_ctr = ctr as i64;
                            let now = now_ms();
                            if now - win.0 >= 1000 {
                                win = (now, 0);
                            }
                            win.1 += 1;
                            if win.1 > MSG_PER_SEC {
                                continue;
                            }
                            let Some(cmd) = proto::parse(&plain) else { continue };
                            if !authed {
                                let Cmd::Hello { name } = cmd else { break 'outer };
                                match admit(serial, &device, &name, pairing, tx.clone()) {
                                    Ok(welcome) => {
                                        authed = true;
                                        if !link.send(&welcome) {
                                            break 'outer;
                                        }
                                        push_now(&tx, true);
                                    }
                                    Err(why) => {
                                        let _ = link.stream.write_all(&ws::encode(ws::Op::Text, format!(r#"{{"t":"refused","why":"{}"}}"#, why).as_bytes()));
                                        break 'outer;
                                    }
                                }
                                continue;
                            }
                            if let Cmd::Forget = cmd {
                                let _ = remove_device(&device);
                                break 'outer;
                            }
                            handle(serial, &cmd, &mut held, &tx);
                        }
                    }
                }
            }
        }
    }
    input::release_all(&mut held);
    hub(|h| h.conns.retain(|c| c.serial != serial));
    if authed {
        emit(EVENT_PAD, serde_json::json!({ "player": serial, "left": true }));
        emit_info();
    }
}

/// Lets a phone in after its sealed hello: a remembered phone, or the QR code being used now.
fn admit(serial: u64, device: &str, name: &str, pairing: bool, tx: mpsc::Sender<String>) -> Result<String, &'static str> {
    let out = hub(|h| {
        if h.conns.len() >= MAX_CONNECTIONS {
            return Err("full");
        }
        let now = now_ms();
        let mut rekey = None;
        if pairing {
            // The code is used up the moment a phone proves it has the key, and the phone gets a
            // new key of its own (inside this sealed welcome), so a photo of the QR code is
            // worthless from now on.
            h.pending = None;
            let fresh = random_bytes32().map_err(|_| "error")?;
            let hexk: String = fresh.iter().map(|b| format!("{:02x}", b)).collect();
            rekey = Some(seal::b64url(&fresh));
            h.store.add(devices::Device { id: device.into(), name: name.into(), key: hexk, added_ms: now, last_seen_ms: now });
        } else {
            h.store.seen(device, name, now);
        }
        let _ = devices::save(&h.store);
        h.conns.push(Conn { serial, device: device.into(), name: name.into(), tx });
        Ok((h.level, rekey))
    })
    .unwrap_or(Err("off"))?;
    emit_info();
    let apps = apps_json();
    let rekey = out.1.map(|k| format!(r#","rekey":"{}""#, k)).unwrap_or_default();
    Ok(format!(r#"{{"t":"welcome","pc":{},"level":"{}","player":{},"apps":{}{}}}"#, serde_json::to_string(&pc_name()).unwrap_or_default(), out.0.as_str(), serial, apps, rekey))
}

fn level() -> Level {
    hub(|h| h.level).unwrap_or(Level::Remote)
}

#[cfg(test)]
static SEEN: Mutex<Vec<String>> = Mutex::new(Vec::new());

fn handle(serial: u64, cmd: &Cmd, held: &mut input::Held, tx: &mpsc::Sender<String>) {
    if cmd.needs_full() && level() != Level::Full {
        return;
    }
    #[cfg(test)]
    {
        // Unit tests record the command instead of running it: reaching the Windows input and
        // window code from a test pulls it into the test binary, which then needs the app manifest
        // to start (STATUS_ENTRYPOINT_NOT_FOUND).
        let _ = (serial, &held);
        SEEN.lock().unwrap().push(format!("{:?}", cmd));
        if matches!(cmd, Cmd::List) {
            let _ = tx.send(r#"{"t":"windows","list":[{"id":"w1","title":"Test window","app":"test","front":true}]}"#.into());
        }
    }
    #[cfg(not(test))]
    run(serial, cmd, held, tx);
}

#[cfg(not(test))]
fn run(serial: u64, cmd: &Cmd, held: &mut input::Held, tx: &mpsc::Sender<String>) {
    let app = APP.get();
    match cmd {
        Cmd::Hello { .. } | Cmd::Ping | Cmd::Forget => {}
        Cmd::Move { dx, dy } => {
            input::move_by(*dx, *dy);
        }
        Cmd::Button { b, down } => {
            input::button(held, *b, *down);
        }
        Cmd::Click { b } => {
            input::click(*b);
        }
        Cmd::Scroll { dx, dy } => {
            input::scroll(*dx, *dy);
        }
        Cmd::Text(s) => {
            if !input::text(s) {
                let _ = tx.send(r#"{"t":"note","text":"Windows blocked the typing (the app may be running as administrator)."}"#.into());
            }
        }
        Cmd::Key { key, mods } => {
            input::key(*key, *mods);
        }
        Cmd::Media { action, value } => match *action {
            "mute" | "vol_up" | "vol_down" => {
                input::media_key(action);
            }
            a => crate::win_media::media_control_action(a, *value),
        },
        Cmd::Volume(v) => {
            let _ = crate::win_quick_settings::set_system_volume(*v);
        }
        Cmd::Launch(id) => {
            if let Some(app) = app {
                launch(app, id);
            }
        }
        Cmd::Focus(id) => {
            if let Some(h) = id.strip_prefix('w').and_then(|n| n.parse::<isize>().ok()) {
                // Only windows that are actually open now.
                if crate::win_windows::list_running_windows().iter().any(|w| w.hwnd == h) {
                    crate::win_windows::focus_window(h);
                }
            }
        }
        Cmd::Lens(a) => {
            if let Some(app) = app {
                lens_action(app, a);
            }
        }
        Cmd::Voice { down } => {
            if let Some(app) = app {
                crate::commands::voice::voice_ptt(app.clone(), *down);
            }
        }
        Cmd::List => {
            let _ = tx.send(windows_json());
            let _ = tx.send(format!(r#"{{"t":"apps","apps":{}}}"#, apps_json()));
        }
        Cmd::Pad { x, y, a, b } => {
            if let Some(app) = app {
                let _ = app.emit(EVENT_PAD, serde_json::json!({ "player": serial, "x": x, "y": y, "a": a, "b": b }));
            }
        }
        Cmd::Arcade { open } => {
            if let Some(app) = app {
                match open {
                    Some(game) => crate::commands::mobile::open_arcade(app, game, Some(serial)),
                    None => {
                        let _ = app.emit(EVENT_PAD, serde_json::json!({ "player": serial, "left": true }));
                    }
                }
            }
        }
    }
}

/// Lens actions a phone (or a hand gesture) may run. All low risk.
pub fn lens_action(app: &AppHandle, a: &str) {
    match a {
        "overview" | "show_desktop" => {
            let tool = if a == "overview" { "open_overview" } else { "show_desktop" };
            let _ = app.emit(crate::ai::tools::lens::APPLY_EVENT, serde_json::json!({ "tool": tool, "args": {} }));
        }
        "desktop_next" | "desktop_prev" => {
            let dir = if a == "desktop_next" { "next" } else { "prev" };
            std::thread::spawn(move || {
                if crate::win_workspaces::switch_workspace(dir).is_err() {
                    crate::win_sessions::switch_virtual_desktop(dir);
                }
            });
        }
        "launcher" | "command" => {
            let label = if a == "launcher" { "launcher" } else { "command" };
            let h = app.clone();
            let _ = app.run_on_main_thread(move || crate::commands::surfaces::toggle_surface(h, label.into()));
        }
        "snip" => {
            let _ = crate::commands::snip::snip_start(app.clone(), None, None);
        }
        "lock" => {
            let _ = crate::voice::winops::lock_workstation();
        }
        _ => {}
    }
}

#[cfg(not(test))]
fn pinned() -> Vec<crate::config::PinnedApp> {
    crate::config::load_config().dock.pinned_apps
}

#[cfg(test)]
fn apps_json() -> String {
    "[]".into()
}

#[cfg(not(test))]
fn apps_json() -> String {
    let running: Vec<String> = crate::win_windows::list_running_windows().into_iter().map(|w| w.exe_path.to_lowercase()).collect();
    let list: Vec<serde_json::Value> = pinned()
        .iter()
        .take(24)
        .enumerate()
        .map(|(i, p)| {
            let icon = crate::commands::coreapps::pin_icon(&p.path).or_else(|| crate::win_windows::extract_icon_for_path(&p.path));
            serde_json::json!({ "id": format!("a{}", i), "name": p.name, "icon": icon, "running": running.contains(&p.path.to_lowercase()) })
        })
        .collect();
    serde_json::to_string(&list).unwrap_or_else(|_| "[]".into())
}

#[cfg(not(test))]
fn windows_json() -> String {
    let list: Vec<serde_json::Value> = crate::win_windows::list_running_windows()
        .into_iter()
        .filter(|w| w.process_name.to_lowercase() != "lens-ui.exe" && !w.title.is_empty())
        .take(20)
        .map(|w| {
            let app = std::path::Path::new(&w.process_name).file_stem().and_then(|s| s.to_str()).unwrap_or("").to_string();
            serde_json::json!({ "id": format!("w{}", w.hwnd), "title": w.title, "app": app, "icon": w.icon_data_url, "front": w.is_focused })
        })
        .collect();
    format!(r#"{{"t":"windows","list":{}}}"#, serde_json::to_string(&list).unwrap_or_else(|_| "[]".into()))
}

#[cfg(not(test))]
fn launch(app: &AppHandle, id: &str) {
    let Some(i) = id.strip_prefix('a').and_then(|n| n.parse::<usize>().ok()) else { return };
    let Some(p) = pinned().into_iter().nth(i) else { return };
    if let Some(core) = crate::coreapps::pin_target(&p.path) {
        let _ = crate::commands::coreapps::open_core_app(app, core, None);
        return;
    }
    std::thread::spawn(move || {
        let _ = crate::win_windows::launch_path(&p.path);
    });
}

// ------------------------------------------------------------------------------- now playing

static LAST_NOW: Mutex<(String, String)> = Mutex::new((String::new(), String::new()));

#[cfg(test)]
fn now_json() -> (String, String, Option<String>) {
    (r#"{"t":"now","title":"","playing":false}"#.into(), String::new(), None)
}

#[cfg(not(test))]
fn now_json() -> (String, String, Option<String>) {
    let n = crate::win_media::get_media_now_playing();
    let volume = crate::win_quick_settings::get_quick_settings_state().volume;
    let pos = if n.is_playing { n.position_ms + now_ms().saturating_sub(n.updated_ms) } else { n.position_ms };
    let j = serde_json::json!({
        "t": "now", "title": n.title, "artist": n.artist, "app": n.source_app, "playing": n.is_playing,
        "positionMs": pos.min(n.duration_ms.max(pos)), "durationMs": n.duration_ms, "volume": volume
    });
    let track = format!("{}\u{1f}{}\u{1f}{}", n.source_app, n.title, n.artist);
    (j.to_string(), track, n.thumbnail_data_url)
}

fn push_now(tx: &mpsc::Sender<String>, force: bool) {
    let (j, track, art) = now_json();
    let mut last = LAST_NOW.lock().unwrap_or_else(|e| e.into_inner());
    let changed_track = force || last.1 != track;
    // Art up to ~300 KB; bigger thumbnails are skipped rather than slowing the phone.
    if changed_track {
        let url = art.filter(|a| a.len() < 300_000);
        let _ = tx.send(serde_json::json!({ "t": "art", "url": url }).to_string());
    }
    if force || last.0 != j {
        let _ = tx.send(j.clone());
    }
    if !force {
        *last = (j, track);
    }
}

/// Every 1.5 s while phones are connected: what's playing, when it changed.
fn pusher() {
    while is_running() && !STOP.load(Ordering::SeqCst) {
        std::thread::sleep(Duration::from_millis(1500));
        let txs: Vec<mpsc::Sender<String>> = hub(|h| h.conns.iter().map(|c| c.tx.clone()).collect()).unwrap_or_default();
        if txs.is_empty() {
            continue;
        }
        let (j, track, art) = now_json();
        let mut last = LAST_NOW.lock().unwrap_or_else(|e| e.into_inner());
        if last.1 != track {
            let url = art.filter(|a| a.len() < 300_000);
            let msg = serde_json::json!({ "t": "art", "url": url }).to_string();
            txs.iter().for_each(|t| drop(t.send(msg.clone())));
        }
        if last.0 != j {
            txs.iter().for_each(|t| drop(t.send(j.clone())));
        }
        *last = (j, track);
    }
}

/// Connected phones' player numbers and names (for the Arcade lobby).
pub fn players() -> Vec<(u64, String)> {
    hub(|h| h.conns.iter().map(|c| (c.serial, c.name.clone())).collect()).unwrap_or_default()
}

/// Called once at start-up: serves if the person left Lens Mobile on.
pub fn start_if_enabled(app: &AppHandle) {
    let _ = APP.set(app.clone());
    let cfg = crate::config::load_config().mobile;
    if cfg.enabled {
        if let Err(e) = start(app, &cfg.level) {
            if let Ok(mut n) = NOTE.lock() {
                *n = Some(e);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const LOCAL: Ipv4Addr = Ipv4Addr::new(192, 168, 1, 20);
    const PHONE: IpAddr = IpAddr::V4(Ipv4Addr::new(192, 168, 1, 77));

    fn head(raw: &str) -> Head {
        parse_head(raw).unwrap()
    }

    #[test]
    fn page_and_socket_requests_parse() {
        let h = head("GET /ws?d=0123456789abcdef HTTP/1.1\r\nHost: 192.168.1.20:43121\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nOrigin: http://192.168.1.20:43121\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==");
        assert!(h.upgrade);
        assert_eq!(h.path, "/ws");
        assert_eq!(h.query, "d=0123456789abcdef");
        assert_eq!(gate(LOCAL, 43121, PHONE, &h), Ok(()));
        assert_eq!(crate::music::remote::form_value(&h.query, "d").as_deref(), Some("0123456789abcdef"));
    }

    #[test]
    fn gate_refuses_strangers_rebinding_and_other_sites() {
        let ok = "GET / HTTP/1.1\r\nHost: 192.168.1.20:43121";
        assert_eq!(gate(LOCAL, 43121, PHONE, &head(ok)), Ok(()));
        // Another subnet, or the internet.
        assert!(gate(LOCAL, 43121, IpAddr::V4(Ipv4Addr::new(192, 168, 2, 9)), &head(ok)).is_err());
        assert!(gate(LOCAL, 43121, IpAddr::V4(Ipv4Addr::new(8, 8, 8, 8)), &head(ok)).is_err());
        // DNS rebinding: a hostname instead of this PC's address.
        assert!(gate(LOCAL, 43121, PHONE, &head("GET / HTTP/1.1\r\nHost: evil.example:43121")).is_err());
        // A socket opened by some other web page.
        let other = "GET /ws?d=x HTTP/1.1\r\nHost: 192.168.1.20:43121\r\nUpgrade: websocket\r\nOrigin: http://evil.example\r\nSec-WebSocket-Key: abc";
        assert_eq!(gate(LOCAL, 43121, PHONE, &head(other)), Err((403, "Lens Mobile only talks to its own page.")));
        // Posting anything.
        assert!(gate(LOCAL, 43121, PHONE, &head("POST / HTTP/1.1\r\nHost: 192.168.1.20:43121")).is_err());
    }

    #[test]
    fn static_files_and_headers() {
        assert!(static_file("/").unwrap().1.contains("Lens Mobile"));
        assert!(static_file("/seal.js").is_some());
        assert!(static_file("/../config.json").is_none());
        let r = String::from_utf8(http_response(200, "text/html", b"x", "192.168.1.20:43121")).unwrap();
        assert!(r.contains("connect-src ws://192.168.1.20:43121"));
        assert!(r.contains("script-src 'self'"));
        assert!(r.contains("frame-ancestors 'none'"));
    }

    #[test]
    fn the_page_is_ascii_and_loads_nothing_from_the_internet() {
        for (name, body) in [("index.html", PAGE_HTML), ("mobile.css", PAGE_CSS), ("mobile.js", PAGE_JS), ("seal.js", SEAL_JS)] {
            assert!(body.is_ascii(), "{name} must be ASCII");
            assert!(!body.contains("https://"), "{name} must not load anything from the internet");
            assert!(!body.contains("style=\""), "{name}: inline styles are blocked by the page's CSP");
        }
    }

    /// End-to-end with a real browser: `LENS_MOBILE_E2E=<dir> cargo test --lib mobile::tests::serve_for_e2e -- --ignored`
    /// serves on this machine's LAN address, writes the QR address to <dir>/pair.txt, and after
    /// <dir>/done appears writes what the phone sent to <dir>/seen.txt (tools/parity/mobile/e2e.mjs).
    #[test]
    #[ignore]
    fn serve_for_e2e() {
        let dir = std::path::PathBuf::from(std::env::var("LENS_MOBILE_E2E").expect("LENS_MOBILE_E2E"));
        start_core("full").expect("start");
        let info = new_pairing().unwrap();
        std::fs::write(dir.join("pair.txt"), info.pair_url.unwrap()).unwrap();
        for _ in 0..600 {
            if dir.join("done").exists() {
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        let seen = SEEN.lock().unwrap().join("\n");
        let devices = info_devices_names();
        std::fs::write(dir.join("seen.txt"), format!("{}\nDEVICES:{}", seen, devices)).unwrap();
        stop();
    }

    fn info_devices_names() -> String {
        info().devices.iter().map(|d| d.name.clone()).collect::<Vec<_>>().join(",")
    }

    #[test]
    fn off_by_default() {
        let c = MobileConfig::default();
        assert!(!c.enabled);
        assert_eq!(c.level, "full");
    }
}
