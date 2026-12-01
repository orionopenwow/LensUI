//! The smallest WebSocket (RFC 6455) Lens Mobile needs: the handshake answer and frames. Pure and
//! unit-tested; the socket loop lives in `server.rs`.
//!
//! Limits on purpose: client frames must be masked (browsers always mask), payloads above
//! `MAX_PAYLOAD` close the connection, fragmented messages are refused (the phone page never
//! sends them).

use base64::Engine;

pub const MAX_PAYLOAD: usize = 64 * 1024;
const GUID: &str = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

/// `Sec-WebSocket-Accept` for a client's `Sec-WebSocket-Key`.
pub fn accept_key(client_key: &str) -> String {
    let d = ring::digest::digest(&ring::digest::SHA1_FOR_LEGACY_USE_ONLY, format!("{}{}", client_key.trim(), GUID).as_bytes());
    base64::engine::general_purpose::STANDARD.encode(d.as_ref())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Op {
    Text,
    Binary,
    Close,
    Ping,
    Pong,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Frame {
    pub op: Op,
    pub payload: Vec<u8>,
}

#[derive(Debug, PartialEq)]
pub enum Parse {
    /// Need more bytes.
    More,
    /// A frame, and how many bytes it used.
    Frame(Frame, usize),
    /// Protocol error: close the connection.
    Bad(&'static str),
}

/// Parses one client frame from the start of `buf`.
pub fn parse(buf: &[u8]) -> Parse {
    if buf.len() < 2 {
        return Parse::More;
    }
    let fin = buf[0] & 0x80 != 0;
    if buf[0] & 0x70 != 0 {
        return Parse::Bad("reserved bits set");
    }
    let op = match buf[0] & 0x0f {
        0x1 => Op::Text,
        0x2 => Op::Binary,
        0x8 => Op::Close,
        0x9 => Op::Ping,
        0xA => Op::Pong,
        _ => return Parse::Bad("unsupported opcode"),
    };
    if !fin {
        return Parse::Bad("fragmented frames are not supported");
    }
    if buf[1] & 0x80 == 0 {
        return Parse::Bad("client frames must be masked");
    }
    let mut len = (buf[1] & 0x7f) as usize;
    let mut at = 2;
    if len == 126 {
        if buf.len() < 4 {
            return Parse::More;
        }
        len = u16::from_be_bytes([buf[2], buf[3]]) as usize;
        at = 4;
    } else if len == 127 {
        if buf.len() < 10 {
            return Parse::More;
        }
        let mut b = [0u8; 8];
        b.copy_from_slice(&buf[2..10]);
        let l = u64::from_be_bytes(b);
        if l > MAX_PAYLOAD as u64 {
            return Parse::Bad("frame too large");
        }
        len = l as usize;
        at = 10;
    }
    if len > MAX_PAYLOAD {
        return Parse::Bad("frame too large");
    }
    if matches!(op, Op::Close | Op::Ping | Op::Pong) && len > 125 {
        return Parse::Bad("control frame too large");
    }
    if buf.len() < at + 4 + len {
        return Parse::More;
    }
    let mask = [buf[at], buf[at + 1], buf[at + 2], buf[at + 3]];
    at += 4;
    let payload: Vec<u8> = buf[at..at + len].iter().enumerate().map(|(i, b)| b ^ mask[i % 4]).collect();
    Parse::Frame(Frame { op, payload }, at + len)
}

/// A server frame (never masked).
pub fn encode(op: Op, payload: &[u8]) -> Vec<u8> {
    let code = match op {
        Op::Text => 0x1,
        Op::Binary => 0x2,
        Op::Close => 0x8,
        Op::Ping => 0x9,
        Op::Pong => 0xA,
    };
    let mut out = Vec::with_capacity(payload.len() + 10);
    out.push(0x80 | code);
    let n = payload.len();
    if n < 126 {
        out.push(n as u8);
    } else if n <= u16::MAX as usize {
        out.push(126);
        out.extend_from_slice(&(n as u16).to_be_bytes());
    } else {
        out.push(127);
        out.extend_from_slice(&(n as u64).to_be_bytes());
    }
    out.extend_from_slice(payload);
    out
}

/// A close frame with a status code (4001 = this phone was removed, 4002 = Lens Mobile is off).
pub fn close(code: u16) -> Vec<u8> {
    encode(Op::Close, &code.to_be_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn masked(op: u8, payload: &[u8]) -> Vec<u8> {
        let mask = [0x37, 0xfa, 0x21, 0x3d];
        let mut v = vec![0x80 | op];
        if payload.len() < 126 {
            v.push(0x80 | payload.len() as u8);
        } else {
            v.push(0x80 | 126);
            v.extend_from_slice(&(payload.len() as u16).to_be_bytes());
        }
        v.extend_from_slice(&mask);
        v.extend(payload.iter().enumerate().map(|(i, b)| b ^ mask[i % 4]));
        v
    }

    #[test]
    fn rfc_6455_handshake_example() {
        assert_eq!(accept_key("dGhlIHNhbXBsZSBub25jZQ=="), "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=");
    }

    #[test]
    fn rfc_6455_masked_hello() {
        // RFC 6455 §5.7: a single-frame masked text message "Hello".
        let f = [0x81, 0x85, 0x37, 0xfa, 0x21, 0x3d, 0x7f, 0x9f, 0x4d, 0x51, 0x58];
        assert_eq!(parse(&f), Parse::Frame(Frame { op: Op::Text, payload: b"Hello".to_vec() }, 11));
        assert_eq!(parse(&f[..6]), Parse::More);
    }

    #[test]
    fn medium_frames_and_server_encoding() {
        let p = vec![7u8; 300];
        match parse(&masked(0x2, &p)) {
            Parse::Frame(f, used) => {
                assert_eq!(f.op, Op::Binary);
                assert_eq!(f.payload, p);
                assert_eq!(used, 2 + 2 + 4 + 300);
            }
            other => panic!("{:?}", other),
        }
        let e = encode(Op::Binary, &p);
        assert_eq!(&e[..4], &[0x82, 126, 1, 44]);
        assert_eq!(encode(Op::Text, b"hi"), vec![0x81, 2, b'h', b'i']);
        assert_eq!(close(4001), vec![0x88, 2, 0x0f, 0xa1]);
    }

    #[test]
    fn refuses_what_a_browser_never_sends() {
        // Unmasked.
        assert_eq!(parse(&[0x81, 0x02, b'h', b'i']), Parse::Bad("client frames must be masked"));
        // Fragmented.
        assert_eq!(parse(&[0x01, 0x82, 0, 0, 0, 0, 1, 2]), Parse::Bad("fragmented frames are not supported"));
        // Too large.
        let mut big = vec![0x82, 0x80 | 127];
        big.extend_from_slice(&(10_000_000u64).to_be_bytes());
        assert_eq!(parse(&big), Parse::Bad("frame too large"));
        // Unknown opcode.
        assert_eq!(parse(&[0x83, 0x80, 0, 0, 0, 0]), Parse::Bad("unsupported opcode"));
    }
}
