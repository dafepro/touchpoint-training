# Mobile practice UX backlog

Two independent mobile walkthroughs on December 1, 2026 followed a featured practice from Start through recording work and History. A separate check used sample coach requests in the deployed frontend. This list tracks the agreed order of work. Update the status and verification column as each item lands.

| Priority | Status | Change | Acceptance check |
| --- | --- | --- | --- |
| 1 | Implemented on branch · ready for review | Make set actions predictable. Emphasize the counter or timer, label exit and forward actions, and confirm the actual work before ending a set early. | At zero, partial and full counts the player can predict what a tap records. Timed sets visibly pause and resume. Undo remains reachable when available. |
| 2 | Implemented on branch · ready for review | During rest, show one immediate next set or drill. Offer a named list for switching drills. | Between sets the next label names the same drill and correct set. At a drill boundary it names the next drill. Switching and returning preserves recorded work. |
| 3 | Implemented on branch · ready for review | Put the movement cue, dosage, essential setup and compact demo above the fold. Collapse repeated notes and settings. | At 390 × 844 the first cue and work controls are visible together. Opening the demo leaves the underlying layout stationary. |
| 4 | Implemented on branch · ready for review | Give a realistic total practice duration and start prescribed warm-ups in their own phase. | A player can tell how much time to allow. They can skip a warm-up, and practices without one start the first drill directly. |
| 5 | Implemented on branch · ready for review | Lead home with Resume, an assignment or a playable suggestion. Keep My playbook and Create practice close by. | Signed-out newcomers can start immediately. Only an established connection failure prompts reconnection. |
| 6 | Implemented on branch · ready for review | Make History show the actual session origin and recorded work. | Featured, assigned and self-made runs remain distinguishable. Partial runs show real counts or measured time and offer Resume. The recap distinguishes full and partial sets. Mixed rep and timed sessions label measured seconds as timed work. |
| 7 | Implemented on branch · ready for review | Label practice creation and make all drill filters discoverable. Keep search, With video, add buttons and the running count. | A player can find Agility and With video, add a drill and preview the resulting practice on a narrow phone. |
| 8 | Implemented on branch · ready for review | Put the coach request's current action first. | Review practice leads during review, progress leads during publishing, and Text practice or Copy link leads when ready. Technical details and alert preferences are secondary. |
| 9 | Implemented on branch · ready for review | Surface the prescribed cooldown between the final set and the saved recap. | Agility foundations offers its easy two-minute finish, with a skip action. Practices without a prescribed cooldown can finish immediately. |

## Item 1 verification

The active dock keeps +1 rep in a fixed position and emphasizes Finish set when the player reaches the target. Ending early opens a confirmation with the actual reps or elapsed time. A timed set pauses before confirmation and can be resumed. The Playbook browser journey covers cancelling at zero and recording a partial count into History. The integration tests cover keeping a timer paused and recording only its checkpoint. A walkthrough using the Agility foundations catalog checked 1 of 15, cancellation, and advancing at 15 of 15. The desktop header link padding was also tightened after a 200% zoom check exposed horizontal overflow before entering the workout.

## Item 2 verification

Rest names the drill, set number and foot that will actually start. The forward button starts that work in one tap. Letting the countdown expire leaves the player ready to start. The Drills button opens a named list with targets and highlights the current drill. Completed drills open for review. In Agility foundations, switching away from Glute bridges with three reps entered and returning restored all three. The next rest showed Pogos only after the second Glute bridges set. Browser coverage includes returning after reload, a 12-drill list, compact layouts and reduced motion.

## Item 3 verification

The active drill shows the first movement cues, full written setup, equipment and space beside the compact demo and dosage. Drill details holds the remaining directions, coaching focus, practice note and credits. Set progress opens on demand. Field settings moved to the header, with a Standard display shortcut in the large dock. On a 390 × 844 phone with Agility foundations, the cue, setup and rep controls fit without scrolling. Opening demo help kept the cue at the same vertical position. The browser regression also checks the return from video help and access to the remaining instructions.

## Item 4 verification

Agility foundations shows the coach’s 20–25 minute estimate and the four-minute warm-up before Start. A phone walkthrough checked Back, Resume and Skip to set 1, then confirmed Glute bridges opened at zero of 15 with its mat setup. The timer waits at zero for an explicit start. First touch & close control, which has no warm-up, opened directly on Two-cone control. Browser tests exercise pause, reload, expiry and skip in six layouts and motion configurations. Session tests verify elapsed warm-up time stays out of recorded work. Existing practice passes supply the timing from their note and first drill setup. Without a coach estimate, mixed timed and untimed practices show a lower bound when known and self-paced otherwise.

## Item 5 verification

Home leads with an active session, a coach assignment, or the featured practice. A phone walkthrough started Agility foundations while signed out, resumed its warm-up after another assignment arrived, and started Soft Touch to Speed as an assigned player in a fresh context. My playbook moves focus into the collection. Create practice opens the builder. Tests cover a first request failing, an expired previously connected login, and retrying after a network error. Only a successful authenticated lookup sets the tab’s connection marker. No player identity or assignments are stored in that marker.

## Item 6 verification

History records the start path and shows actual reps and timed work. Older records carry an Assigned label only when they have a coach assignment ID. A 390-pixel phone walkthrough of Agility foundations showed five of eleven sets complete, six partial, 105 reps and 1:36 of timed work. Mobile Chromium and WebKit cover continuing from two reps to three after reload and keeping one history entry. At 320 pixels the player can open a drill breakdown from Me and resume the same session. Repeated mobile checks cover saving mid-set, reloading directly after a rep tap, and discarding a resumed attempt to restore the original count. Storage checks cover stale writes, backup restore and restarting a timer from its saved elapsed time.

## Item 7 verification

A player can open Create practice, select Agility and With video, add Pogos and preview it with its three sets of 25 reps. Phone walkthroughs at 320 and 390 pixels confirmed that every quick filter fits without horizontal scrolling. The filter controls and Done button keep their positions as the result list shrinks. Returning from preview retains the practice, search and filter selections. Browser tests also cover using the full Filters sheet and clearing filters while keeping a search.

## Item 8 verification

The request card leads with the action for its current state. A publishing coach can open Review practice, follow Build, Publish and Verify link after approval, and share once the service returns a live practice URL. A failed build or deployment exposes its run link. At delivery, Text practice leads for a saved phone recipient and Copy link leads otherwise. The original brief, private contacts, drill breakdown, and technical links sit in Request details. Browser alert preferences open from Alerts.

Phone walkthroughs at 320 and 390 pixels used simulated requests and publication updates. Browser tests follow the same request through approval, a failed deployment, verification and sharing. They also exercise read-only review, revision retries, manual texting and a single ready notification.

## Item 9 verification

Agility foundations offers “Walk easily for 2 minutes” after the last Wall sits set. The player can start the timer, skip and save, or undo the last set. Back pauses a running cooldown. Resume returns to it, and reaching zero leaves Save practice available. The recap and History show cooldown time separately from measured work. Practices without a prescribed finish go straight to their recap.

The 320- and 390-pixel walkthroughs used the real prescription and a locally seeded last set. Skipping and finishing early both preserved the 11 recorded sets, 105 reps and 3:15 of timed work. Mobile Chromium and WebKit tests also covered pause, reload, returning from Home, saving at zero, undo and the direct finish.

## Follow-up phone walkthrough

Two independent 390 × 844 walkthroughs covered Agility foundations as a new player and a returning player. Both found the four-minute warm-up, skip and next-set controls. Both had to touch the phone repeatedly or type to log a full set, and both found too much coaching text on the rest screen.

The practice note and full drill guide now open on request. Work shows the immediate movement and any prescribed numeric hold or pause in the directions. Rest keeps the upcoming drill, dose and countdown visible. A player can log the full rep target in one tap from zero. Entering a partial count shows the amount on the log button and asks for confirmation. The counter buttons keep their positions. The second walkthrough identified the two-second hold and the shifting decrement control, which were corrected and checked on the real practice.

The reviewer recorded five full sets and six partial sets and saw “11 / 11 sets recorded.” Item 6 tracks the recap correction, including the label for timed work. Item 9 tracks the missing two-minute finish.

## Visual checks across the backlog

Keep the paper surfaces, serif headings and soccer field markings. Use terracotta for starting or selecting, green for progress and forward actions, amber for recoverable problems and red for exit or discard. Pair each color with a label or symbol. Use subtle gradients only where they help, such as a hint of more content in a scrolling filter row. Leave space around the cue and the action. Keep targets at least 44 pixels, the dock stable during transitions and focus intact under reduced motion.
