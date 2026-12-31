//! The sound of an MPEG-TS stream without its picture, for listening only.
//!
//! Kick has no stream with sound alone, and its smaller ones carry a much poorer copy of the sound.
//! So the picture is taken out here, before it reaches the player: nothing decodes or keeps it, and
//! the sound's own bytes pass through untouched.

const PACKET: usize = 188;
const SYNC: u8 = 0x47;

/// Fed with the pieces of one segment, in order.
#[derive(Default)]
pub struct SoundOnly {
    /// A packet cut in two by the end of a piece.
    rest: Vec<u8>,
    tables: Option<u16>,
    pictures: Vec<u16>,
    /// Not a transport stream: handed on as it is.
    foreign: bool,
}

impl SoundOnly {
    /// Appends what is left of `piece` to `out`.
    pub fn push(&mut self, piece: &[u8], out: &mut Vec<u8>) {
        if self.foreign {
            out.extend_from_slice(piece);
            return;
        }
        self.rest.extend_from_slice(piece);
        let whole = self.rest.len() / PACKET * PACKET;
        let mut bytes = std::mem::take(&mut self.rest);
        for at in (0..whole).step_by(PACKET) {
            let packet = &mut bytes[at..at + PACKET];
            if packet[0] != SYNC {
                self.foreign = true;
                out.extend_from_slice(&bytes[at..]);
                return;
            }
            if self.keep(packet) {
                out.extend_from_slice(packet);
            }
        }
        self.rest = bytes.split_off(whole);
    }

    /// Whatever never became a whole packet.
    pub fn finish(&mut self, out: &mut Vec<u8>) {
        out.append(&mut self.rest);
    }

    fn keep(&mut self, packet: &mut [u8]) -> bool {
        let pid = (u16::from(packet[1] & 0x1f) << 8) | u16::from(packet[2]);
        if self.pictures.contains(&pid) {
            return false;
        }
        if packet[1] & 0x40 != 0 {
            if pid == 0 {
                self.tables = section(packet).and_then(|s| {
                    // Programs follow the header; number 0 names the network, not a program.
                    s.get(8..s.len().checked_sub(4)?)?
                        .chunks_exact(4)
                        .find(|p| p[0] != 0 || p[1] != 0)
                        .map(|p| (u16::from(p[2] & 0x1f) << 8) | u16::from(p[3]))
                });
            } else if self.tables == Some(pid) {
                if let Some(section) = section(packet) {
                    self.pictures = drop_pictures(section);
                }
            }
        }
        true
    }
}

/// The table that begins in this packet, from its id through its checksum, when it ends here too.
fn section(packet: &mut [u8]) -> Option<&mut [u8]> {
    if packet[3] & 0x10 == 0 {
        return None;
    }
    let mut at = 4;
    if packet[3] & 0x20 != 0 {
        at += 1 + usize::from(packet[4]);
    }
    at += 1 + usize::from(*packet.get(at)?);
    let length = (usize::from(*packet.get(at + 1)? & 0x0f) << 8) | usize::from(*packet.get(at + 2)?);
    packet.get_mut(at..at + 3 + length)
}

/// Takes the pictures out of the program's list of streams, so that no player waits for them.
/// Returns where they were.
fn drop_pictures(section: &mut [u8]) -> Vec<u16> {
    let mut dropped = Vec::new();
    if section.len() < 16 || section[0] != 2 {
        return dropped;
    }
    let end = section.len() - 4;
    let first = 12 + ((usize::from(section[10] & 0x0f) << 8) | usize::from(section[11]));
    let (mut from, mut to) = (first, first);
    while from + 5 <= end {
        let next = from + 5 + ((usize::from(section[from + 3] & 0x0f) << 8) | usize::from(section[from + 4]));
        if next > end {
            return Vec::new();
        }
        // MPEG-1/2, MPEG-4, H.264, H.265.
        if matches!(section[from], 0x01 | 0x02 | 0x10 | 0x1b | 0x24) {
            dropped.push((u16::from(section[from + 1] & 0x1f) << 8) | u16::from(section[from + 2]));
        } else {
            section.copy_within(from..next, to);
            to += next - from;
        }
        from = next;
    }
    if dropped.is_empty() {
        return dropped;
    }
    let length = to + 4 - 3;
    section[1] = (section[1] & 0xf0) | (length >> 8) as u8;
    section[2] = length as u8;
    let sum = checksum(&section[..to]);
    section[to..to + 4].copy_from_slice(&sum.to_be_bytes());
    section[to + 4..].fill(0xff);
    dropped
}

fn checksum(bytes: &[u8]) -> u32 {
    bytes.iter().fold(u32::MAX, |sum, byte| {
        (0..8).fold(sum ^ (u32::from(*byte) << 24), |s, _| if s >> 31 == 1 { (s << 1) ^ 0x04c1_1db7 } else { s << 1 })
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn packet(pid: u16, start: bool, payload: &[u8]) -> Vec<u8> {
        let mut p = vec![SYNC, (pid >> 8) as u8 | if start { 0x40 } else { 0 }, pid as u8, 0x10];
        p.extend_from_slice(payload);
        p.resize(PACKET, 0xff);
        p
    }

    fn table(id: u8, body: &[u8]) -> Vec<u8> {
        let length = 5 + body.len() + 4;
        let mut s = vec![id, 0xb0 | (length >> 8) as u8, length as u8, 0, 1, 0xc1, 0, 0];
        s.extend_from_slice(body);
        let sum = checksum(&s);
        s.extend_from_slice(&sum.to_be_bytes());
        s.insert(0, 0); // where the table begins
        s
    }

    fn stream() -> Vec<u8> {
        [
            packet(0, true, &table(0, &[0, 1, 0xef, 0xff])),
            packet(0xfff, true, &table(2, &[0xe1, 0x00, 0xf0, 0, 0x1b, 0xe1, 0x01, 0xf0, 0, 0x0f, 0xe1, 0x00, 0xf0, 0])),
            packet(0x101, true, b"picture"),
            packet(0x100, true, b"sound 1"),
            packet(0x101, false, b"picture"),
            packet(0x100, false, b"sound 2"),
        ]
        .concat()
    }

    #[test]
    fn keeps_the_sound_byte_for_byte_however_it_is_cut() {
        let ts = stream();
        for size in [1, 100, 188, 200, ts.len()] {
            let (mut filter, mut out) = (SoundOnly::default(), Vec::new());
            for piece in ts.chunks(size) {
                filter.push(piece, &mut out);
            }
            filter.finish(&mut out);
            assert_eq!(out.len(), 4 * PACKET, "pieces of {size}");
            assert_eq!(out[..PACKET], ts[..PACKET]);
            assert_eq!(out[2 * PACKET..3 * PACKET], ts[3 * PACKET..4 * PACKET]);
            assert_eq!(out[3 * PACKET..], ts[5 * PACKET..]);
        }
    }

    #[test]
    fn the_program_lists_only_the_sound_and_its_checksum_holds() {
        let (mut filter, mut out) = (SoundOnly::default(), Vec::new());
        filter.push(&stream(), &mut out);
        let s = section(&mut out[PACKET..2 * PACKET]).unwrap();
        assert_eq!(s[12..s.len() - 4], [0x0f, 0xe1, 0x00, 0xf0, 0]);
        // Over a whole table, checksum included, the sum comes to nothing.
        assert_eq!(checksum(s), 0);
    }

    #[test]
    fn anything_else_passes_untouched() {
        let mp4: Vec<u8> = (0..1000u32).map(|i| i as u8).collect();
        let (mut filter, mut out) = (SoundOnly::default(), Vec::new());
        for piece in mp4.chunks(300) {
            filter.push(piece, &mut out);
        }
        filter.finish(&mut out);
        assert_eq!(out, mp4);
    }
}
