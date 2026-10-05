// Writes deploy/sandbox/seccomp-sandbox.json (run: node deploy/sandbox/make-seccomp.mjs). The list is the generator so a reviewer can read and change it
// by name; the JSON is what docker loads. Default action is deny (EPERM). Network syscalls that act on an existing socket stay allowed because the
// only socket that can exist is AF_UNIX: socket() itself is allowed ONLY with domain 1 (AF_UNIX), so AF_INET, AF_INET6, AF_NETLINK and AF_PACKET fail.
// A Node build that needs one more syscall shows up as EPERM in `node deploy/sandbox/verify.mjs`: add its name here and regenerate.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const ALLOW = `accept accept4 access arch_prctl bind brk capget chdir clock_getres clock_gettime clock_nanosleep clone clone3 close close_range connect
copy_file_range dup dup2 dup3 epoll_create epoll_create1 epoll_ctl epoll_pwait epoll_pwait2 epoll_wait eventfd eventfd2 execve execveat exit exit_group
faccessat faccessat2 fadvise64 fallocate fchdir fchmod fchmodat fcntl fdatasync flock fstat fstatfs fsync ftruncate truncate futex futex_waitv getcwd getdents
getdents64 getegid geteuid getgid getgroups getpeername getpgid getpgrp getpid getppid getpriority getrandom getresgid getresuid getrlimit getrusage
getsockname getsockopt gettid gettimeofday getuid inotify_add_watch inotify_init inotify_init1 inotify_rm_watch ioctl kill listen lseek lstat madvise
membarrier memfd_create mincore mkdir mkdirat mlock mmap mprotect mremap msync munmap nanosleep newfstatat open openat openat2 pipe pipe2 poll ppoll prctl
pread64 preadv preadv2 prlimit64 pselect6 pwrite64 pwritev read readahead readlink readlinkat readv recvfrom recvmmsg recvmsg rename renameat renameat2
restart_syscall rmdir rseq rt_sigaction rt_sigpending rt_sigprocmask rt_sigqueueinfo rt_sigreturn rt_sigsuspend rt_sigtimedwait sched_get_priority_max
sched_get_priority_min sched_getaffinity sched_getparam sched_getscheduler sched_setaffinity sched_yield select sendfile sendmmsg sendmsg sendto
set_robust_list set_tid_address setpriority setrlimit setsid setsockopt shutdown sigaltstack signalfd signalfd4 socketpair stat statfs statx symlink symlinkat
sync_file_range sysinfo tgkill timer_create timer_delete timer_settime timerfd_create timerfd_gettime timerfd_settime times tkill umask uname unlink unlinkat
utimensat utimes wait4 waitid write writev`.split(/\s+/).filter(Boolean);

export const profile = () => ({
  defaultAction: 'SCMP_ACT_ERRNO', defaultErrnoRet: 1,
  archMap: [{ architecture: 'SCMP_ARCH_X86_64', subArchitectures: ['SCMP_ARCH_X86', 'SCMP_ARCH_X32'] }, { architecture: 'SCMP_ARCH_AARCH64', subArchitectures: ['SCMP_ARCH_ARM'] }],
  comment: 'Solvarium agent sandbox (SEC-007). Default deny. socket() only for AF_UNIX (1); AF_INET (2), AF_INET6 (10), AF_NETLINK (16), AF_PACKET (17) and every other family fail with EPERM. Regenerate with node deploy/sandbox/make-seccomp.mjs.',
  syscalls: [
    { names: [...new Set(ALLOW)].sort(), action: 'SCMP_ACT_ALLOW' },
    { names: ['socket'], action: 'SCMP_ACT_ALLOW', args: [{ index: 0, value: 1, op: 'SCMP_CMP_EQ' }] },
  ],
});

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(new URL('./seccomp-sandbox.json', import.meta.url), JSON.stringify(profile(), null, 2) + '\n');
  console.log('wrote deploy/sandbox/seccomp-sandbox.json (' + new Set(ALLOW).size + ' syscalls + socket(AF_UNIX))');
}
