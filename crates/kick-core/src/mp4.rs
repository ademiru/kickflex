//! Puts a finished `.ts` recording into an `.mp4`. The picture (H.264) and the sound (AAC) move over
//! byte for byte; only the wrapping changes, so nothing is re-encoded and nothing is lost.

use std::fs::File;
use std::io::{BufReader, BufWriter, Read, Result, Seek, SeekFrom, Write};
use std::path::Path;

/// Ticks per second of a broadcast's clock, and of everything here but the sound track.
const CLOCK: i64 = 90_000;
/// A longer hole between two frames is a pause or a reconnect, not a late frame.
const HOLE: i64 = CLOCK;
const PACKET: usize = 188;

fn bad(what: &str) -> std::io::Error {
    std::io::Error::new(std::io::ErrorKind::InvalidData, what.to_owned())
}

/// Both streams on one line without holes: the clock of a broadcast jumps where a recording was
/// paused or the streamer reconnected.
#[derive(Default)]
struct Timeline {
    shift: Option<i64>,
    /// Where each stream has got to.
    ends: [i64; 2],
}

impl Timeline {
    fn place(&mut self, stream: usize, at: i64) -> i64 {
        let shift = *self.shift.get_or_insert(-at);
        let mut out = at + shift;
        if (out - self.ends[stream]).abs() > HOLE {
            out = self.ends[0].max(self.ends[1]);
            self.shift = Some(out - at);
        }
        self.ends[stream] = self.ends[stream].max(out);
        out
    }
}

struct Sample {
    size: u32,
    /// Start, in the track's own ticks.
    at: i64,
    /// How much later it is shown than decoded.
    late: u32,
    key: bool,
}

#[derive(Default)]
struct Track {
    samples: Vec<Sample>,
    /// Runs of samples lying together in the file: where, and which sample begins them.
    chunks: Vec<(u64, u32)>,
}

/// A unit of one stream still arriving.
#[derive(Default)]
struct Unit {
    data: Vec<u8>,
    /// Decoding and showing time on the timeline; `None` until the first one begins.
    time: Option<(i64, i64)>,
}

struct Writer<W: Write> {
    out: W,
    at: u64,
    last: Option<usize>,
    tracks: [Track; 2],
    sps: Vec<u8>,
    pps: Vec<u8>,
    /// Profile, rate index and channels, as the sound's own header gives them.
    sound: Option<(u8, u8, u8)>,
}

const RATES: [u32; 13] = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

/// The units between the start codes of an H.264 byte stream.
fn nal_units(data: &[u8]) -> impl Iterator<Item = &[u8]> {
    let mut starts = Vec::new();
    let mut i = 0;
    while i + 3 <= data.len() {
        if data[i..i + 3] == [0, 0, 1] {
            starts.push(i);
            i += 3;
        } else {
            i += 1;
        }
    }
    (0..starts.len()).filter_map(move |n| {
        let end = starts.get(n + 1).copied().unwrap_or(data.len());
        let unit = &data[starts[n] + 3..end];
        let long = unit.iter().rposition(|b| *b != 0)? + 1;
        Some(&unit[..long])
    })
}

/// One frame of AAC: profile, rate index, channels, its bytes without the header, and the rest.
fn sound_frame(data: &[u8]) -> Option<((u8, u8, u8), &[u8], &[u8])> {
    if data.len() < 7 || data[0] != 0xff || data[1] & 0xf6 != 0xf0 {
        return None;
    }
    let size = (data[3] as usize & 3) << 11 | (data[4] as usize) << 3 | data[5] as usize >> 5;
    let head = if data[1] & 1 == 1 { 7 } else { 9 };
    let about = ((data[2] >> 6) + 1, data[2] >> 2 & 15, (data[2] & 1) << 2 | data[3] >> 6);
    if size <= head || size > data.len() || about.1 as usize >= RATES.len() {
        return None;
    }
    Some((about, &data[head..size], &data[size..]))
}

impl<W: Write> Writer<W> {
    fn sample(&mut self, track: usize, parts: &[&[u8]], sample: Sample) -> Result<()> {
        if self.last != Some(track) {
            self.last = Some(track);
            self.tracks[track].chunks.push((self.at, self.tracks[track].samples.len() as u32));
        }
        for part in parts {
            self.out.write_all(part)?;
        }
        self.at += sample.size as u64;
        self.tracks[track].samples.push(sample);
        Ok(())
    }

    fn picture(&mut self, unit: &Unit) -> Result<()> {
        let Some((decode, show)) = unit.time else { return Ok(()) };
        let mut body = Vec::with_capacity(unit.data.len() + 16);
        let mut key = false;
        let mut shows = false;
        for nal in nal_units(&unit.data) {
            match nal[0] & 0x1f {
                7 if self.sps.is_empty() => self.sps = nal.to_vec(),
                8 if self.pps.is_empty() => self.pps = nal.to_vec(),
                5 => key = true,
                // Delimiters and padding only matter on the way.
                9 | 12 => continue,
                _ => {}
            }
            shows |= matches!(nal[0] & 0x1f, 1..=5);
            body.extend((nal.len() as u32).to_be_bytes());
            body.extend(nal);
        }
        // Nothing can be shown before the first whole picture.
        if !shows || self.sps.is_empty() || (self.tracks[0].samples.is_empty() && !key) {
            return Ok(());
        }
        let at = self.tracks[0].samples.last().map_or(decode, |last| decode.max(last.at + 1));
        let late = (show - at).max(0) as u32;
        self.sample(0, &[&body], Sample { size: body.len() as u32, at, late, key })
    }

    fn noise(&mut self, unit: &Unit) -> Result<()> {
        let Some((_, show)) = unit.time else { return Ok(()) };
        let mut rest = &unit.data[..];
        let mut first = true;
        while let Some((about, frame, next)) = sound_frame(rest) {
            rest = next;
            let about = *self.sound.get_or_insert(about);
            let rate = RATES[about.1 as usize] as i64;
            let due = show * rate / CLOCK;
            // Frames follow one another exactly; only a real gap moves them.
            let at = match self.tracks[1].samples.last() {
                Some(last) if !first || due - (last.at + 1024) < rate / 25 => last.at + 1024,
                _ => due,
            };
            first = false;
            self.sample(1, &[frame], Sample { size: frame.len() as u32, at, late: 0, key: true })?;
        }
        Ok(())
    }
}

fn stamp(b: &[u8]) -> i64 {
    (b[0] as i64 >> 1 & 7) << 30 | (b[1] as i64) << 22 | (b[2] as i64 >> 1) << 15 | (b[3] as i64) << 7 | b[4] as i64 >> 1
}

/// Reads the broadcast's packets and hands over every whole picture and piece of sound.
fn read(mut from: impl Read, to: &mut Writer<impl Write>) -> Result<()> {
    let mut packet = [0u8; PACKET];
    let mut table = None;
    let mut pids: [Option<u16>; 2] = [None; 2];
    let mut units = [Unit::default(), Unit::default()];
    let mut line = Timeline::default();
    loop {
        match from.read_exact(&mut packet) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::UnexpectedEof => break,
            Err(e) => return Err(e),
        }
        if packet[0] != 0x47 {
            return Err(bad("not a broadcast packet"));
        }
        let begins = packet[1] & 0x40 != 0;
        let pid = (packet[1] as u16 & 0x1f) << 8 | packet[2] as u16;
        if packet[3] & 0x10 == 0 {
            continue;
        }
        let from = if packet[3] & 0x20 != 0 { 5 + packet[4] as usize } else { 4 };
        let Some(body) = packet.get(from..).filter(|b| !b.is_empty()) else { continue };
        if begins && (pid == 0 || Some(pid) == table) {
            let Some(section) = body.get(1 + body[0] as usize..).filter(|s| s.len() > 12) else { continue };
            let end = (3 + ((section[1] as usize & 15) << 8 | section[2] as usize)).min(section.len()).saturating_sub(4);
            if pid == 0 {
                table = Some((section[10] as u16 & 0x1f) << 8 | section[11] as u16);
                continue;
            }
            let mut at = 12 + ((section[10] as usize & 15) << 8 | section[11] as usize);
            let mut found: [Option<u16>; 2] = [None; 2];
            while at + 5 <= end {
                let id = (section[at + 1] as u16 & 0x1f) << 8 | section[at + 2] as u16;
                match section[at] {
                    0x1b => found[0] = found[0].or(Some(id)),
                    0x0f => found[1] = found[1].or(Some(id)),
                    // Another kind of picture would be silently missing from the file.
                    0x24 => return Err(bad("not H.264")),
                    _ => {}
                }
                at += 5 + ((section[at + 3] as usize & 15) << 8 | section[at + 4] as usize);
            }
            pids = found;
            continue;
        }
        let Some(stream) = pids.iter().position(|p| *p == Some(pid)) else { continue };
        if !begins {
            if units[stream].time.is_some() {
                units[stream].data.extend_from_slice(body);
            }
            continue;
        }
        let done = std::mem::take(&mut units[stream]);
        if stream == 0 { to.picture(&done)? } else { to.noise(&done)? }
        if body.len() < 19 || body[..3] != [0, 0, 1] || body[7] & 0x80 == 0 {
            continue;
        }
        let show = stamp(&body[9..14]);
        let decode = if body[7] & 0x40 != 0 { stamp(&body[14..19]) } else { show };
        let placed = line.place(stream, decode);
        // Showing time may have wrapped around where decoding time had not.
        let late = (show - decode).rem_euclid(1 << 33);
        units[stream].time = Some((placed, placed + if late > HOLE * 10 { 0 } else { late }));
        units[stream].data.extend_from_slice(body.get(9 + body[8] as usize..).unwrap_or_default());
    }
    let [picture, noise] = &units;
    to.picture(picture)?;
    to.noise(noise)
}

/// Reads single bits and the variable-length numbers of an H.264 header.
struct Bits<'a>(&'a [u8], usize);

impl Bits<'_> {
    fn take(&mut self, n: usize) -> Option<u32> {
        let mut out = 0;
        for _ in 0..n {
            out = out << 1 | (self.0.get(self.1 / 8)? >> (7 - self.1 % 8) & 1) as u32;
            self.1 += 1;
        }
        Some(out)
    }
    fn number(&mut self) -> Option<u32> {
        let mut zeros = 0;
        while self.take(1)? == 0 {
            zeros += 1;
            if zeros > 31 {
                return None;
            }
        }
        Some((1u32 << zeros) - 1 + self.take(zeros)?)
    }
    fn signed(&mut self) -> Option<i32> {
        let n = self.number()? as i32;
        Some(if n % 2 == 0 { -(n / 2) } else { n / 2 + 1 })
    }
}

/// Width and height of the picture, from its sequence header.
fn picture_size(sps: &[u8]) -> Option<(u16, u16)> {
    let mut plain = Vec::with_capacity(sps.len());
    let mut zeros = 0;
    for &b in sps.get(1..)? {
        // After two zeros a 3 is only an escape.
        if b == 3 && zeros >= 2 {
            zeros = 0;
            continue;
        }
        zeros = if b == 0 { zeros + 1 } else { 0 };
        plain.push(b);
    }
    let mut b = Bits(&plain, 0);
    let profile = b.take(8)?;
    b.take(16)?;
    b.number()?;
    let mut chroma = 1;
    if matches!(profile, 100 | 110 | 122 | 244 | 44 | 83 | 86 | 118 | 128 | 138 | 139 | 134) {
        chroma = b.number()?;
        if chroma == 3 {
            b.take(1)?;
        }
        b.number()?;
        b.number()?;
        b.take(1)?;
        if b.take(1)? == 1 {
            for list in 0..if chroma == 3 { 12 } else { 8 } {
                if b.take(1)? == 0 {
                    continue;
                }
                let (mut last, mut next) = (8, 8);
                for _ in 0..if list < 6 { 16 } else { 64 } {
                    if next != 0 {
                        next = (last + b.signed()? + 256) % 256;
                    }
                    if next != 0 {
                        last = next;
                    }
                }
            }
        }
    }
    b.number()?;
    match b.number()? {
        0 => {
            b.number()?;
        }
        1 => {
            b.take(1)?;
            b.signed()?;
            b.signed()?;
            for _ in 0..b.number()?.min(255) {
                b.signed()?;
            }
        }
        _ => {}
    }
    b.number()?;
    b.take(1)?;
    let wide = (b.number()?.checked_add(1)?).checked_mul(16)?;
    let rows = b.number()?.checked_add(1)?;
    let whole = b.take(1)?;
    if whole == 0 {
        b.take(1)?;
    }
    let mut tall = rows.checked_mul(16)?.checked_mul(2 - whole)?;
    let mut wide = wide;
    b.take(1)?;
    if b.take(1)? == 1 {
        let across = if chroma == 1 || chroma == 2 { 2 } else { 1 };
        let down = (if chroma == 1 { 2 } else { 1 }) * (2 - whole);
        let (left, right, top, bottom) = (b.number()?, b.number()?, b.number()?, b.number()?);
        wide = wide.checked_sub(across * left.checked_add(right)?)?;
        tall = tall.checked_sub(down * top.checked_add(bottom)?)?;
    }
    Some((wide.try_into().ok()?, tall.try_into().ok()?))
}

fn part(name: &[u8; 4], inside: &[&[u8]]) -> Vec<u8> {
    let size = 8 + inside.iter().map(|p| p.len()).sum::<usize>();
    let mut out = Vec::with_capacity(size);
    out.extend((size as u32).to_be_bytes());
    out.extend(name);
    for p in inside {
        out.extend(*p);
    }
    out
}

fn words(list: &[u32]) -> Vec<u8> {
    list.iter().flat_map(|w| w.to_be_bytes()).collect()
}

/// `(count, value)` pairs behind their own count, for values that mostly repeat.
fn runs(values: impl Iterator<Item = u32>) -> Vec<u8> {
    let mut list: Vec<(u32, u32)> = Vec::new();
    for v in values {
        match list.last_mut() {
            Some(last) if last.1 == v => last.0 += 1,
            _ => list.push((1, v)),
        }
    }
    let mut out = words(&[0, list.len() as u32]);
    out.extend(list.iter().flat_map(|(n, v)| words(&[*n, *v])));
    out
}

const MATRIX: [u32; 9] = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x4000_0000];

/// The table of one track, and how long it lasts in clock ticks. `ticks`: its ticks per second.
fn track(id: u32, track: &Track, ticks: u32, entry: &[u8], size: Option<(u16, u16)>) -> (Vec<u8>, i64) {
    let s = &track.samples;
    let usual = if s.len() > 1 { (s[s.len() - 1].at - s[0].at) / (s.len() as i64 - 1) } else { 1024 };
    let lasts = |i: usize| s.get(i + 1).map_or(usual, |next| next.at - s[i].at) as u32;
    let own = s[s.len() - 1].at + usual - s[0].at;
    let whole = own * CLOCK / ticks as i64;
    let begins = s[0].at * CLOCK / ticks as i64;
    let video = size.is_some();
    let (w, h) = size.unwrap_or_default();

    let mut chunk_sizes: Vec<(u32, u32)> = Vec::new();
    for (i, (_, first)) in track.chunks.iter().enumerate() {
        let next = track.chunks.get(i + 1).map_or(s.len() as u32, |c| c.1);
        if chunk_sizes.last().is_none_or(|l| l.1 != next - first) {
            chunk_sizes.push((i as u32 + 1, next - first));
        }
    }
    let mut stsc = words(&[0, chunk_sizes.len() as u32]);
    stsc.extend(chunk_sizes.iter().flat_map(|(first, n)| words(&[*first, *n, 1])));
    let mut stsz = words(&[0, 0, s.len() as u32]);
    stsz.extend(s.iter().flat_map(|x| x.size.to_be_bytes()));
    let mut co64 = words(&[0, track.chunks.len() as u32]);
    co64.extend(track.chunks.iter().flat_map(|c| c.0.to_be_bytes()));
    let mut stbl = vec![
        part(b"stsd", &[&words(&[0, 1]), entry]),
        part(b"stts", &[&runs((0..s.len()).map(lasts))]),
        part(b"stsc", &[&stsc]),
        part(b"stsz", &[&stsz]),
        part(b"co64", &[&co64]),
    ];
    if video {
        let keys: Vec<u32> = (0u32..).zip(s).filter(|(_, x)| x.key).map(|(i, _)| i + 1).collect();
        stbl.push(part(b"stss", &[&words(&[0, keys.len() as u32]), &words(&keys)]));
        stbl.push(part(b"ctts", &[&runs(s.iter().map(|x| x.late))]));
    }
    let stbl: Vec<&[u8]> = stbl.iter().map(Vec::as_slice).collect();
    let head = if video { part(b"vmhd", &[&words(&[1, 0, 0])]) } else { part(b"smhd", &[&words(&[0, 0])]) };
    let here = part(b"dinf", &[&part(b"dref", &[&words(&[0, 1]), &part(b"url ", &[&words(&[1])])])]);
    let minf = part(b"minf", &[&head, &here, &part(b"stbl", &stbl)]);
    let mut mdhd = words(&[0x0100_0000, 0, 0, 0, 0, ticks]);
    mdhd.extend((own as u64).to_be_bytes());
    mdhd.extend(words(&[0x55c4_0000]));
    let kind: &[u8; 4] = if video { b"vide" } else { b"soun" };
    let hdlr = part(b"hdlr", &[&words(&[0, 0]), kind, &words(&[0, 0, 0]), b"KickFlex\0"]);
    let mdia = part(b"mdia", &[&part(b"mdhd", &[&mdhd]), &hdlr, &minf]);

    let mut tkhd = words(&[0x0100_0003, 0, 0, 0, 0, id, 0]);
    tkhd.extend(((begins + whole) as u64).to_be_bytes());
    tkhd.extend(words(&[0, 0, 0, if video { 0 } else { 0x0100_0000 }]));
    tkhd.extend(words(&MATRIX));
    tkhd.extend(words(&[(w as u32) << 16, (h as u32) << 16]));
    // A stream that begins later than the other says so instead of being pulled forward.
    let mut list = Vec::new();
    if begins > 0 {
        list.extend((begins as u64).to_be_bytes());
        list.extend((-1i64).to_be_bytes());
        list.extend(words(&[0x10000]));
    }
    list.extend((whole as u64).to_be_bytes());
    list.extend(0i64.to_be_bytes());
    list.extend(words(&[0x10000]));
    let edts = part(b"edts", &[&part(b"elst", &[&words(&[0x0100_0000, if begins > 0 { 2 } else { 1 }]), &list])]);
    (part(b"trak", &[&part(b"tkhd", &[&tkhd]), &edts, &mdia]), begins + whole)
}

fn picture_entry(sps: &[u8], pps: &[u8], (w, h): (u16, u16)) -> Vec<u8> {
    let mut about = vec![1, sps[1], sps[2], sps[3], 0xff, 0xe1];
    about.extend((sps.len() as u16).to_be_bytes());
    about.extend(sps);
    about.push(1);
    about.extend((pps.len() as u16).to_be_bytes());
    about.extend(pps);
    let mut fixed = vec![0u8; 78];
    fixed[7] = 1;
    fixed[24..26].copy_from_slice(&w.to_be_bytes());
    fixed[26..28].copy_from_slice(&h.to_be_bytes());
    fixed[28..36].copy_from_slice(&words(&[0x48_0000, 0x48_0000]));
    fixed[41] = 1;
    fixed[75] = 24;
    fixed[76..].copy_from_slice(&[0xff, 0xff]);
    part(b"avc1", &[&fixed, &part(b"avcC", &[&about])])
}

fn sound_entry((profile, rate, channels): (u8, u8, u8)) -> Vec<u8> {
    let about = [profile << 3 | rate >> 1, rate << 7 | channels << 3];
    let decoder = [&[0x04, 17, 0x40, 0x15, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x05, 2][..], &about].concat();
    // The first descriptor holds everything after its own two bytes.
    let descriptor = [&[0x03, 3 + decoder.len() as u8 + 2 + 3, 0, 0, 0][..], &decoder, &[0x06, 1, 2]].concat();
    let mut descriptor = descriptor;
    descriptor[1] = descriptor.len() as u8 - 2;
    descriptor[6] = 13 + 2 + 2;
    let mut fixed = vec![0u8; 28];
    fixed[7] = 1;
    fixed[17] = channels.clamp(1, 2);
    fixed[19] = 16;
    fixed[24..28].copy_from_slice(&(RATES[rate as usize].min(0xffff) << 16).to_be_bytes());
    part(b"mp4a", &[&fixed, &part(b"esds", &[&words(&[0]), &descriptor])])
}

/// Writes `from` (`.ts`) as `to` (`.mp4`); returns how many seconds it plays.
pub fn from_ts(from: &Path, to: &Path) -> Result<f64> {
    let source = BufReader::with_capacity(1 << 20, File::open(from)?);
    let mut out = BufWriter::with_capacity(1 << 20, File::create(to)?);
    let head = part(b"ftyp", &[b"isom", &words(&[512]), b"isomiso2avc1mp41"]);
    out.write_all(&head)?;
    // The size comes last; it may not fit the short form.
    out.write_all(&words(&[1]))?;
    out.write_all(b"mdat")?;
    out.write_all(&[0; 8])?;
    let begins = head.len() as u64;
    let mut w = Writer { out, at: begins + 16, last: None, tracks: Default::default(), sps: vec![], pps: vec![], sound: None };
    read(source, &mut w)?;
    if w.tracks[0].samples.is_empty() || w.sps.len() < 4 || w.pps.is_empty() {
        return Err(bad("no picture"));
    }
    let size = picture_size(&w.sps).ok_or_else(|| bad("unknown picture size"))?;
    let (video, mut long) = track(1, &w.tracks[0], CLOCK as u32, &picture_entry(&w.sps, &w.pps, size), Some(size));
    let sound = w.sound.filter(|_| !w.tracks[1].samples.is_empty()).map(|about| {
        let (table, whole) = track(2, &w.tracks[1], RATES[about.1 as usize], &sound_entry(about), None);
        long = long.max(whole);
        table
    });
    let mut mvhd = words(&[0x0100_0000, 0, 0, 0, 0, CLOCK as u32]);
    mvhd.extend((long as u64).to_be_bytes());
    mvhd.extend(words(&[0x10000, 0x0100_0000, 0, 0]));
    mvhd.extend(words(&MATRIX));
    mvhd.extend(words(&[0, 0, 0, 0, 0, 0, 3]));
    w.out.write_all(&part(b"moov", &[&part(b"mvhd", &[&mvhd]), &video, sound.as_deref().unwrap_or_default()]))?;
    let mut file = w.out.into_inner().map_err(|e| e.into_error())?;
    file.seek(SeekFrom::Start(begins + 8))?;
    file.write_all(&(w.at - begins).to_be_bytes())?;
    file.sync_all()?;
    Ok(long as f64 / CLOCK as f64)
}

/// The recording as an `.mp4` beside it, without its old copy. When that can't be done, or the new
/// file would be shorter than the `seconds` recorded, the original stays the recording.
pub fn finish(ts: &Path, seconds: f64) -> std::path::PathBuf {
    let keep = ts.to_path_buf();
    let done = (|| -> Result<std::path::PathBuf> {
        let dir = ts.parent().ok_or_else(|| bad("no folder"))?;
        let stem = ts.file_stem().unwrap_or_default().to_string_lossy();
        let mut temp = tempfile::Builder::new().suffix(".part").tempfile_in(dir)?.into_temp_path();
        let long = from_ts(ts, &temp)?;
        if (long - seconds).abs() > 4.0 + seconds * 0.02 {
            return Err(bad(&format!("{long:.1} s instead of {seconds:.1} s")));
        }
        loop {
            let path = crate::grab::free_path(dir, &stem, "mp4");
            match temp.persist_noclobber(&path) {
                Ok(()) => return Ok(path),
                Err(e) if e.error.kind() == std::io::ErrorKind::AlreadyExists => temp = e.path,
                Err(e) => return Err(e.error),
            }
        }
    })();
    match done {
        Ok(path) => {
            if let Err(e) = std::fs::remove_file(ts) {
                log::warn!("removing the original recording: {e}");
            }
            path
        }
        Err(e) => {
            log::warn!("the recording stays as .ts: {e}");
            keep
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn holes_close_and_streams_stay_together() {
        let mut line = Timeline::default();
        let frame = CLOCK / 50;
        assert_eq!(line.place(0, 90 * CLOCK), 0);
        assert_eq!(line.place(0, 90 * CLOCK + frame), frame);
        assert_eq!(line.place(1, 90 * CLOCK + frame / 2), frame / 2);
        // Paused for ten minutes: sound arrives first and the picture keeps its distance to it.
        assert_eq!(line.place(1, 690 * CLOCK), frame);
        assert_eq!(line.place(0, 690 * CLOCK + frame), 2 * frame);
        // The streamer reconnected and the clock began again.
        assert_eq!(line.place(0, 0), 2 * frame);
    }

    #[test]
    fn splits_pictures_and_sound() {
        let units: Vec<_> = nal_units(&[0, 0, 0, 1, 0x67, 9, 0, 0, 1, 0x65, 1, 2]).collect();
        assert_eq!(units, [&[0x67u8, 9][..], &[0x65, 1, 2]]);
        let frame = [0xff, 0xf1, 0x4c, 0x80, 0x01, 0x3f, 0xfc, 7, 8];
        let two = [frame, frame].concat();
        let (about, body, rest) = sound_frame(&two).unwrap();
        assert_eq!((about, body, rest.len()), ((2, 3, 2), &[7u8, 8][..], 9));
        assert!(sound_frame(&two[..8]).is_none());
        // 48 kHz stereo AAC-LC is always 0x11 0x90.
        assert!(sound_entry(about).windows(4).any(|w| w == [0x05, 2, 0x11, 0x90]));
    }

    #[test]
    fn reads_the_size_of_the_picture() {
        // From a 1080p60 broadcast on Kick.
        let sps = [103, 100, 0, 42, 172, 44, 165, 1, 224, 8, 159, 151, 1, 106, 2, 2, 2, 128, 0, 1, 244, 0, 0, 234, 96, 112, 0, 0, 15, 66, 64, 0, 1, 232, 72, 55];
        assert_eq!(picture_size(&sps), Some((1920, 1080)));
        assert_eq!(picture_size(&sps[..6]), None);
    }

    #[test]
    fn a_broken_recording_stays_as_it_was() {
        let dir = tempfile::tempdir().unwrap();
        let ts = dir.path().join("a.ts");
        std::fs::write(&ts, [0u8; 400]).unwrap();
        assert_eq!(finish(&ts, 10.0), ts);
        assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    /// `KICKFLEX_TS=recording.ts KICKFLEX_TS_SECONDS=42 cargo test -p kick-core real_recording -- --ignored --nocapture`
    #[test]
    #[ignore = "needs a real recording"]
    fn real_recording() {
        let ts = std::path::PathBuf::from(std::env::var("KICKFLEX_TS").unwrap());
        let seconds: f64 = std::env::var("KICKFLEX_TS_SECONDS").unwrap().parse().unwrap();
        let began = std::time::Instant::now();
        let before = ts.metadata().unwrap().len();
        let out = finish(&ts, seconds);
        println!("{} -> {} bytes in {:?}", before, out.metadata().unwrap().len(), began.elapsed());
        assert_eq!(out.extension().unwrap(), "mp4");
        assert!(!ts.exists());
    }
}
