use std::{
    fs::OpenOptions,
    io::{self, Write},
    path::Path,
};

pub const TEST_FILE: &str = "SOLVARIUM_WHATIF_TEST_URL_FILE";

pub fn open(url: &str, capture: Option<&Path>) -> io::Result<()> {
    if let Some(path) = capture {
        if !path.is_absolute() {
            return Err(io::ErrorKind::InvalidInput.into());
        }
        let mut options = OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::{MetadataExt, OpenOptionsExt};
            let dir = path
                .parent()
                .ok_or(io::ErrorKind::InvalidInput)?
                .symlink_metadata()?;
            if !dir.is_dir() || dir.mode() & 0o077 != 0 || dir.uid() != unsafe { libc::geteuid() } {
                return Err(io::ErrorKind::PermissionDenied.into());
            }
            options.mode(0o600);
        }
        return writeln!(options.open(path)?, "{url}");
    }
    if open_browser(url) {
        Ok(())
    } else {
        Err(io::ErrorKind::Other.into())
    }
}

#[cfg(target_os = "macos")]
fn open_browser(url: &str) -> bool {
    use std::ffi::c_void;
    type Ref = *const c_void;
    #[link(name = "CoreFoundation", kind = "framework")]
    unsafe extern "C" {
        fn CFURLCreateWithBytes(
            allocator: Ref,
            bytes: *const u8,
            len: isize,
            encoding: u32,
            base: Ref,
        ) -> Ref;
        fn CFRelease(object: Ref);
    }
    #[link(name = "CoreServices", kind = "framework")]
    unsafe extern "C" {
        fn LSOpenCFURLRef(url: Ref, app: *mut Ref) -> i32;
    }
    unsafe {
        let value = CFURLCreateWithBytes(
            std::ptr::null(),
            url.as_ptr(),
            url.len() as isize,
            0x08000100,
            std::ptr::null(),
        );
        if value.is_null() {
            return false;
        }
        let ok = LSOpenCFURLRef(value, std::ptr::null_mut()) == 0;
        CFRelease(value);
        ok
    }
}

#[cfg(windows)]
fn open_browser(url: &str) -> bool {
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL};
    let url: Vec<u16> = url.encode_utf16().chain([0]).collect();
    unsafe {
        ShellExecuteW(
            null_mut(),
            windows_sys::w!("open"),
            url.as_ptr(),
            null(),
            null(),
            SW_SHOWNORMAL,
        ) as isize
            > 32
    }
}

#[cfg(windows)]
pub fn error(reason: &str) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{MB_ICONERROR, MessageBoxW};
    let message: Vec<u16> = reason.encode_utf16().chain([0]).collect();
    unsafe {
        MessageBoxW(
            std::ptr::null_mut(),
            message.as_ptr(),
            windows_sys::w!("Solvarium What-If"),
            MB_ICONERROR,
        );
    }
}

#[cfg(not(windows))]
pub fn error(reason: &str) {
    eprintln!("Solvarium What-If: {reason}");
}
