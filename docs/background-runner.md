# Background jobs and saved project files

## Learner interface

Run activity stays visible next to the execution controls: an indeterminate
progress bar, the reported startup/restore/compile/run/save phase, and elapsed
time. The Run button shows activity, and the header uses the compact badge described in the course design guide. No percentage or completion
estimate is invented. Phase changes are announced politely; the elapsed clock is
not an announcement every second. A run in another course names its owner and
offers the existing return link. Cancellation, compiler/program errors and
project-save failures retain their separate meanings. Reduced-motion settings
stop the decorative spinner. Activity settles only when the existing operation
finishes, fails or is cancelled; the indicator does not submit work itself.

Run captures the current editor bytes and selected lesson command. It starts the
runner on demand, restores the last committed project, applies that captured file,
and invokes the real Go compiler. The lesson shows starting, restoring, compiling,
running/testing, saving, and the final exit status. Combined stdout/stderr is shown
in Output; raw timing/RSS measurements are optional. An edited result is not judged
against the original example. Stop run cancels the job without discarding Linux.

The Linux iframe stays alive between lessons but is offscreen, inert, and outside
keyboard navigation until Open Linux terminal is selected. It is an optional
advanced tool, not a required step. Normal jobs have stdin closed; interactive
programs must be run from the terminal. A separate-tab terminal is a separate,
unsaved guest. Active terminal commands disable lesson submission and idle stop.

## Job bridge

The parent accepts messages only from its own same-origin guest frame. Jobs have
unique IDs. Source bytes and shell scripts travel through 9P files, not pasted
terminal text. Source destinations are bounded Go paths below the project root.
One job runs at a time; edits and lesson navigation cannot mutate a queued source
snapshot. Status, stdout/stderr and exit files are polled from the share. The Go
helper supplies explicit compile/run/test phases. The Go helper copies each child process’s combined stdout/stderr immediately
to the job file and stops that child after 2 MiB (not a process file-size limit,
which would also prevent the compiler from linking executables) and the UI retains at most 200,000 characters per result.
Transient share files are removed after snapshot acknowledgement.

Cancelling freezes the job shell, recursively freezes/kills its descendants, and
then checkpoints the project. Killing only the shell process group is insufficient:
the Go helper gives compiler/program children their own process groups. Existing
helper build/test and program time limits still apply. Browser termination or a
crashed guest can interrupt this process; there is no claim of crash-proof saving.

## Persistence and stopping

A checkpoint is a gzip tar archive of `/root/work/go-foundry`, including sources,
TinyDB data and measurements. Rebuildable binaries and project compiler caches
are excluded. The Go SDK, base Linux filesystem, process state, and files outside
the project are not persisted. A restart boots a clean prepared runtime and
overlays the project archive on the prepared project before any queued editor file
is applied. Baseline files missing from the archive remain available; intentionally
deleting a baseline source file is not preserved across restart. Newly created
source/data files and changes to saved files are preserved.

After each job (including compiler errors and cancellation), the guest creates an
archive and transfers its bytes to the parent. IndexedDB database
`go-foundry-workspace-v1`, store `snapshots`, key `project` holds the last archive
and timestamp. If reading saved project storage fails, startup is blocked rather than assuming
an empty project: a later successful write must not replace inaccessible existing
work with a fresh baseline. A successful **transaction completion**, not a successful `put`
request alone, is acknowledged. The previous checkpoint remains intact if the
transaction aborts. A failed archive restoration never replaces that checkpoint
with the fresh baseline. If restoration fails, Download saved project keeps a
backup and the explicit Start a fresh project action offers recovery. Only after
confirmation does it delete that one project record; editor drafts, observations,
results and completion marks remain untouched. Compressed automatic snapshots are limited to 32 MiB;
oversize/save failures leave the guest alive and require a manual archive export.

A Web Lock grants one active project runner per browser origin, preventing two
Go Foundry tabs from silently overwriting the same snapshot. A second tab can
still read/edit its own drafts; it must stop the first runner before starting.
Browsers without Web Locks cannot start this persistence-enabled runner safely.

The default idle interval is **30 minutes**. The learner can select 5, 15, 30 or
60 minutes, or Never, in Code runner. Run completion, terminal activity and timeout
changes reset the idle clock. Running jobs and terminal commands suspend idle
stopping. Manual stop and idle stop both checkpoint first and remove the guest
only after IndexedDB confirms success. If saving fails, the runner stays open and
the interface gives an export instruction. Background browser suspension can delay
the timer; it is rechecked when the page becomes visible.

Editor drafts, predictions, completion marks and last run results retain their
`go-foundry:v1:` local-storage keys, independently of the project archive. A draft
not yet run can therefore differ from the last executed source in the guest.
Download saved project gives an ordinary portable backup. Browser storage can be
cleared or evicted; automatic checkpoints are not permanent backups and cannot
save changes after an abrupt OS/browser kill. A before-unload warning remains for
an active guest. No complete offline runtime is offered yet: saved workspace data
alone does not eliminate the startup network requirement.

## Verification

`npm test` checks native starter/edited outputs and job error/source transport.
`npm run test:browser` uses a bridge stub to exercise state transitions, storage
failure, tab ownership, timing, keyboard interaction, and narrow/wide themes.
`npm run test:linux` boots the real VM with off-project requests blocked, compiles
all starters, edits and breaks Go source, cancels an infinite program, reruns in
that same guest, and reopens TinyDB after a checkpoint, full page reload and fresh
VM restoration. Its idle test advances only the parent's clock; guest archive
creation and IndexedDB writes remain real. See the CI run and validation record
for observed results. Functional success is not evidence of learning efficacy.

## Integration findings

- An output limit must apply to the output stream, not `ulimit -f` on the compiler:
  a process-wide file-size limit also prevents the Go linker writing its binary.
- A stream limiter must not buffer short output until process exit. The Go helper
  now copies output directly to the shared file, limits it per child process, and
  cancels the process group on overflow. A real long-running program must print
  before it finishes so learners can see progress and choose Stop run.
- xterm emits cursor-position/device replies through `onData` without a human
  typing. Forward those protocol replies, but do not mark them as terminal work
  or reset the idle clock. Otherwise normal shell prompts can disable Run forever.
- Wait for the lesson navigation acknowledgement in interface tests before
  inspecting its draft. A click alone does not mean the hash handler has run.
- Exercise transaction abort **after** a successful IndexedDB put request. The
  guest must stay alive until the transaction, including durable storage failure,
  has completed successfully.

## Complete-series execution

The course data selects a real package below `cmd/`. The helper validates a bare
lesson name, rejects path traversal and the helper's own package, and resolves
`main.go` for programs or `main_test.go` for `check:`/`bench:` jobs. Tests are
compiled first, then the test binary executes. Compilation, test assertion and
program failures have separate status labels. Benchmark mode requests one
iteration with allocation reporting; emulated ns/op is not native performance.
All output still comes from Go, and successful edited output is not compared to
a fixed original-answer checker.

Before packaging, the build warms dependencies for all lesson packages. It
ships no fabricated outputs or remote build service. Current jobs keep their
captured lesson/source while the learner navigates. The runner, saved project,
archive format and existing draft keys remain shared across all twelve labs.

An older saved project can contain the unedited previous helper source. Upgrade
only its exact known checksum, using the helper source embedded in the running
image; preserve any customized bytes. New store operations live in a separate
package file, so an older restored original `store.go` remains compatible.

## Compact runtime availability

Use the existing Code runner control with a single-line label and the Pico lab’s compact status badge (24px terminal icon, 15px circle, 2px surface border, 11px white symbol, bottom-right offset 5px/3px). Green tick (#176b5b) means the guest is ready, blue activity (#175cd3) means an actual startup, job, cancellation or checkpoint still in progress, grey dash (#52616b) means intentionally stopped/uninitialised, red exclamation (#b42318) means unavailable due to a failure loading the host files, guest, saved project or bridge. Retry clears failed state only when real work starts. Amber pause is not used because this runner has no genuine pause control. Normal Go compilation or program errors, test failures, cancellation and completed runs retain warm Linux readiness. Save failures retain the running guest and keep their recovery instructions beside the editor.

App status remains the existing informational control, with no offline-readiness claim or new runtime added. Keep a stable accessible Code runner name, a separate polite status description, 48px minimum hit target and reduced-motion support. Do not put run details in a persistent second line; they belong in the dialog and existing editor state.

Runtime recovery messages are associated with the failed runtime operation. Clear only that stale message after genuine guest readiness, successful restoration or a completed request in the available guest; do not remove unrelated project-saving, learner-code or storage feedback.
