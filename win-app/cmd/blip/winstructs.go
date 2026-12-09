// Windows structures the launcher passes to the job-object calls. They're here, outside the Windows-only file, so
// a test on the Mac can check their sizes match the C layout.
package main

// JOBOBJECT_EXTENDED_LIMIT_INFORMATION (144 bytes on 64-bit Windows; Go's alignment matches the C layout).
type jobLimits struct {
	PerProcessUserTimeLimit int64
	PerJobUserTimeLimit     int64
	LimitFlags              uint32
	MinimumWorkingSetSize   uintptr
	MaximumWorkingSetSize   uintptr
	ActiveProcessLimit      uint32
	Affinity                uintptr
	PriorityClass           uint32
	SchedulingClass         uint32
	IoCounters              [6]uint64
	ProcessMemoryLimit      uintptr
	JobMemoryLimit          uintptr
	PeakProcessMemoryUsed   uintptr
	PeakJobMemoryUsed       uintptr
}

// JOBOBJECT_BASIC_ACCOUNTING_INFORMATION: only ActiveProcesses is read.
type jobAccounting struct {
	Times                    [4]int64
	TotalPageFaultCount      uint32
	TotalProcesses           uint32
	ActiveProcesses          uint32
	TotalTerminatedProcesses uint32
}
