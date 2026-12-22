# Processor time a process has used, in nanoseconds, for each pid read from standard input (macOS: proc_pid_rusage).
import ctypes, sys
lib = ctypes.CDLL('/usr/lib/libproc.dylib')
base = ctypes.CDLL('/usr/lib/libSystem.dylib')
class Timebase(ctypes.Structure):
    _fields_ = [('numer', ctypes.c_uint32), ('denom', ctypes.c_uint32)]
tb = Timebase()
base.mach_timebase_info(ctypes.byref(tb))
for line in sys.stdin:
    buf = (ctypes.c_uint64 * 64)()
    ok = lib.proc_pid_rusage(int(line), 2, ctypes.byref(buf))
    # rusage_info_v2: a 16 byte uuid, then user time and system time in mach ticks.
    print(-1 if ok else (buf[2] + buf[3]) * tb.numer // tb.denom, flush=True)
