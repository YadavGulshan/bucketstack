use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::os::fd::{AsRawFd, FromRawFd};
use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

const MAX_LOG_SIZE: u64 = 10 * 1024 * 1024;
const LOCK_EX: i32 = 2;
const LOCK_UN: i32 = 8;

unsafe extern "C" {
    fn close(fd: i32) -> i32;
    fn dup2(old_fd: i32, new_fd: i32) -> i32;
    fn flock(fd: i32, operation: i32) -> i32;
    fn pipe(fds: *mut i32) -> i32;
}

pub fn init() -> io::Result<()> {
    let path = std::env::temp_dir().join("bucketstack-rust.log");
    let log = open_log(&path)?;
    let mut pipe_fds = [0; 2];
    if unsafe { pipe(pipe_fds.as_mut_ptr()) } == -1 {
        return Err(io::Error::last_os_error());
    }

    let source = unsafe { File::from_raw_fd(pipe_fds[0]) };
    if let Err(error) = std::thread::Builder::new()
        .name("bucketstack-temp-log".into())
        .spawn(move || stream_to_log(source, log))
    {
        unsafe { close(pipe_fds[1]) };
        return Err(error);
    }

    if unsafe { dup2(pipe_fds[1], 1) } == -1 || unsafe { dup2(pipe_fds[1], 2) } == -1 {
        unsafe { close(pipe_fds[1]) };
        return Err(io::Error::last_os_error());
    }
    unsafe { close(pipe_fds[1]) };

    let started_at = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    eprintln!(
        "\n--- BucketStack Rust log started at {started_at} pid={} ---",
        std::process::id()
    );
    Ok(())
}

fn open_log(path: &PathBuf) -> io::Result<File> {
    let file = OpenOptions::new()
        .create(true)
        .read(true)
        .append(true)
        .mode(0o600)
        .open(path)?;
    if !file.metadata()?.is_file() {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "temporary log path is not a regular file",
        ));
    }
    fs::set_permissions(path, fs::Permissions::from_mode(0o600))?;
    Ok(file)
}

fn stream_to_log(mut source: File, mut log: File) {
    let mut buffer = [0; 8192];
    loop {
        match source.read(&mut buffer) {
            Ok(0) => break,
            Ok(size) => {
                if write_bounded_chunk(&mut log, &buffer[..size], MAX_LOG_SIZE).is_err() {
                    break;
                }
            }
            Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
            Err(_) => break,
        }
    }
}

fn write_bounded_chunk(file: &mut File, chunk: &[u8], max_size: u64) -> io::Result<()> {
    if unsafe { flock(file.as_raw_fd(), LOCK_EX) } == -1 {
        return Err(io::Error::last_os_error());
    }

    let result = (|| {
        if file.metadata()?.len() + chunk.len() as u64 > max_size {
            file.set_len(0)?;
        }
        file.seek(SeekFrom::End(0))?;
        file.write_all(chunk)?;
        file.flush()
    })();

    unsafe { flock(file.as_raw_fd(), LOCK_UN) };
    result
}

#[cfg(test)]
mod tests {
    use super::write_bounded_chunk;
    use std::fs::OpenOptions;
    use std::io::{Read, Seek, SeekFrom, Write};

    #[test]
    fn truncates_before_a_write_would_exceed_the_limit() {
        let path =
            std::env::temp_dir().join(format!("bucketstack-log-test-{}.log", std::process::id()));
        let mut file = OpenOptions::new()
            .create(true)
            .truncate(true)
            .read(true)
            .write(true)
            .open(&path)
            .unwrap();
        file.write_all(b"12345678").unwrap();

        write_bounded_chunk(&mut file, b"abcd", 10).unwrap();

        file.seek(SeekFrom::Start(0)).unwrap();
        let mut contents = String::new();
        file.read_to_string(&mut contents).unwrap();
        assert_eq!(contents, "abcd");

        drop(file);
        std::fs::remove_file(path).unwrap();
    }
}
