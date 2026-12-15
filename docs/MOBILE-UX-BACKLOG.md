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
| 10 | Implemented and verified | Give a player who wants something different a visible way to find a practice from Home. | At 390 × 844, a new player can see a clearly labeled alternative alongside the featured Start action. From there they can get a playable mix or browse individual drills by skill without naming a draft. With a coach assignment or active session, Start or Resume stays primary. |
| 11 | Implemented and verified | Show the movement for library drills as soon as the player starts work. | In a suggested or self-built practice, Easy touches shows walking with the ball and turning before the edge. Choose a touch sequence shows the four inside touches, sole roll and short dribble. Check the library for empty cues and review setup-first cues against the authored directions. Keep essential side, hold and order visible. Opening and closing the full guide preserves the timer. |
| 12 | Implemented and verified | Let players choose a focus and judge whether a suggested mix fits their time. | Leave one-tap Surprise me available. A player can optionally request ball control, see whether the proposed drills cover it, and read a duration beside Start. Include known rest. Use a lower bound or “Self-paced” for unmeasured work. When the focus and setup have no match, show which choice the player can change. |
| 13 | Implemented and verified | Let players change one drill in a suggested mix and keep a mix they like. | From a three-drill preview, swap one drill while the other two retain their order and targets. Show when there is no compatible replacement. Save the mix before starting it. On a later visit, a player can distinguish two saved mixes by their focus or drill names and reopen the exact saved lineup. |
| 14 | Implemented and verified | Let a player put the phone down during timed sets. | Start with audio. Listen to the instructions with the timer stopped. Three, two, one, Go starts each clock. Timed sets, rests, drill changes and the final save advance automatically. Counted reps wait for Done. Leaving the screen pauses guidance. |
| 15 | Implemented and verified | Keep one drill and a whole practice distinct from start through finish. | Start a single drill from the library, leave it, resume it and finish it using drill-specific actions. Try another drill returns to the same filtered list and position. A full practice containing one drill still follows the practice flow. |
| 16 | Implemented and verified | Make Home the reliable place to continue unfinished work. | After eight reps, both Back and Save and leave offer Continue on Home with the drill, set and recorded reps. Recent offers the same continuation. Starting over is an explicit secondary action. |
| 17 | Implemented and verified | Give each set one finish action that says what it records. | The button reads Log 15 reps & rest or Log 20 sec & rest and responds to adjustments. A naturally expired timer shows one next action. Interrupted timing still prompts for the actual work. |
| 18 | Implemented and verified | Let the player choose by the soccer skill they want to play. | Shooting, Dribbling, Passing and Pick for me lead to playable options with time and gear. If space is the limiting factor, the player can choose a suitable footprint directly. |
| 19 | Implemented and verified | Keep demonstrations useful with YouTube blocked. | On a restricted phone, opening a demo still shows the movement cue and either a visual sequence or a coach-provided hosted clip. One tap returns to the same set. |
| 20 | Implemented · physical device checks pending | Let music or a podcast play during practice and request a brief pause or lower volume while the coach speaks. | Normal start and resume stay silent. Guidance gives audio back after Go or the end of a standalone cue, and on pause, help, exit or interruption. Confirm behavior on iPhone and Android with a separate app. |
| 21 | Implemented and verified in browsers | Reduce the quiet wait before the next drill. Show when the coach is preparing instructions. | After the warm-up countdown, skip to the first set without generating the same instruction twice. Keep the waveform still until playback starts and the timer stopped until Go. Cancelling during preparation stays silent. |

Items 15–20 follow the December 11 player-flow review. The December 14 request limits music coordination to spoken prompts. Music can continue between prompts and throughout silent rest periods.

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

## Item 10 verification

Find a practice sits beside Start or Resume on Home. Surprise me opens a playable mix for the player's setup. Browse drills opens the searchable library with skill and video filters. A player can start one drill from the list or its preview. Browsing preserves an existing builder draft, and trying to start something else during a session keeps the current session available to resume.

Phone checks with the published catalog placed both actions at y=460 on a 390 × 844 screen and y=502 at 320 × 740. Browser tests cover both paths, a coach assignment, an active session, closing the chooser by keyboard and tapping clear of the bottom navigation. All five journeys passed across six browser and layout configurations.

## Follow-up phone walkthrough

Two independent 390 × 844 walkthroughs covered Agility foundations as a new player and a returning player. Both found the four-minute warm-up, skip and next-set controls. Both had to touch the phone repeatedly or type to log a full set, and both found too much coaching text on the rest screen.

The practice note and full drill guide now open on request. Work shows the immediate movement and any prescribed numeric hold or pause in the directions. Rest keeps the upcoming drill, dose and countdown visible. A player can log the full rep target in one tap from zero. Entering a partial count shows the amount on the log button and asks for confirmation. The counter buttons keep their positions. The second walkthrough identified the two-second hold and the shifting decrement control, which were corrected and checked on the real practice.

The reviewer recorded five full sets and six partial sets and saw “11 / 11 sets recorded.” Item 6 tracks the recap correction, including the label for timed work. Item 9 tracks the missing two-minute finish.

## Choosing a different practice · December 2, 2026

Two Astra reviewers independently used the local review branch in fresh, signed-out phone browsers with a copy of the practice catalog. Both found the featured time, gear and space easy to scan. Both scrolled past the featured card and an empty playbook to reach Surprise me. One found the 83-drill library through Create practice → Add drill. A separate 390 × 844 check placed the featured Start button at y=460 and Surprise me at y=978. Item 10 keeps the featured hierarchy and brings the alternative into reach.

Once inside the mix, both reviewers could read the numbered drills and their prescriptions, but neither could see the session duration before Start. In active play, one reviewer opened the guide twice to learn the movement. The timer paused correctly. A catalog check found 32 of 83 playable drills produced neither a movement cue nor a focus cue for the active card. Those drills still have written instructions in the guide. Item 11 extends the earlier cue work to the reusable library.

Items 12 and 13 include proposed features. In a separate walkthrough, two different shuffles both displayed “Your soccer mix” and “3 drills.” After saving a session, Recent used the same generic description. The existing ranking already accepts a skill focus, and the featured card already summarizes duration. Use those capabilities to help a player make a choice, then make it easy to keep the version they enjoyed.

## Item 11 verification

All 83 playable drills in the December 2 player library now show a movement cue. The 72 standard library drills have cues reviewed against the full directions. For coach and personal drills, the player sees the supplied wording, including prescribed holds and foot changes. Saved practices and shared links retain their original instructions and identifiers.

Phone walkthroughs at 320 × 740 and 390 × 844 checked Easy touches and Choose a touch sequence in a self-built practice. Both cues fit above the timer. Two suggested mixes also opened with the expected movement. Opening the guide paused the timer, closing it kept the remaining time, and Resume continued the same set. Rest showed the countdown and upcoming drill. The two browser regression journeys passed in all six layout and browser configurations.

## Item 12 verification

Surprise me opens a playable mix immediately. Choose focus offers common skills first and the remaining registered skills under More skills. The preview counts the drills that train the chosen skill and marks each matching row when only part of the lineup qualifies. When nothing fits, the player can change focus or see which setup change would unlock a drill. For example, the published catalog offers a shooting drill with 12 × 8 m of space.

On 320 × 740 and 390 × 844 phones the duration and Start fit on the same line. The estimate counts work for each foot and prescribed rest between sets and drills. Browser checks covered a four-minute timed mix, a five-minute lower bound for mixed timed work and reps, and self-paced work. Both recovery paths led to the displayed drill. A sweep of 544 focus, setup and filter combinations checked the published library's matching and no-match results.

## Item 13 verification

Swap a drill opens the current lineup. Pick a spot to see compatible alternatives and their targets. Replacing a drill keeps the other slots and prescriptions in place. If the spot has no alternative, the player can return to the lineup. Save mix stores the displayed practice in My playbook before the player starts. Saved cards show drill names in order so two versions with the same title can be told apart.

Phone walkthroughs saved a mix, swapped its middle drill, saved the edited mix, and reloaded. Both saved versions reopened with their original targets. Recent stayed empty until a practice was started. The swap sheet returned keyboard focus to the originating control. The published library check covered 815 compatible replacements and 55 slots with no alternative. Phone checks at 320 and 390 pixels also verified that saving left Start in the same position.

## Item 15 verification

At 320 and 390 pixels wide, the player can start Two-cone control from Do one drill, leave during the drill, resume it, reload the player and finish. Reloading the recap keeps Try another drill available. Returning restores the library query, video filter and selected row. A second walkthrough covered an expanded list, scroll position and keyboard focus. Starting a drill changed its recommendation rank, so the return check also verifies that the visible rows keep their order. A practice created with only one drill retained its practice start, resume and completion actions.

## Item 16 verification

On Home and in My playbook → Recent, Continue practice shows the drill, set and recorded work. Back pauses the practice. Save and leave returns a player doing a whole practice to Home. Recent keeps unfinished attempts individually selectable. Start over asks for confirmation and keeps the earlier counts in History.

Phone walkthroughs at 320 and 390 pixels left Agility foundations at Glute bridges, set 1 of 2, with 8 of 15 reps. Both Home and Recent reopened the same set with eight reps after a reload. A second save updated it to nine. A separate browser journey resumed drill 2, set 2 and finished with a single history entry. Session and storage tests cover rest, warm-up, cooldown, timed work, switching between two unfinished attempts and restoring a backup.

## Item 17 verification

The recording button shows the amount and what follows. Adjusting the reps updates the button immediately, including while the device is saving. A countdown that finishes on screen offers one tap to log the full set. If timing was interrupted, the player can edit the observed seconds or keep the set unfinished. Ending a timed set early freezes the clock and confirms the whole seconds that will go into History. Audio coach retains automatic timed sets when enabled.

At 320 and 390 pixels, an Agility foundations walkthrough logged nine Glute bridges and entered rest for set 2. Mountain climbers counted down for 20 seconds, waited for Log 20 sec & rest, then resumed at set 2. Pausing and ending that set early recorded the displayed seconds. Browser tests also cover zero reps, the final set, cooldown, interrupted timing and large display.

## Item 18 verification

Find a practice opens with Shooting, Dribbling, Passing and Pick for me. Each choice shows the lineup, estimated time, equipment and playing area beside Start. Once a player sets limits, the finder keeps them across skill changes. If the player chooses Shooting in a 3 × 3 m space, they can accept the suggested 12 × 8 m setup or change their choice. It takes an explicit tap to change the setup.

Phone walkthroughs at 320 and 390 pixels used the published catalog to try all four choices, change the space and start the displayed practice. Matching tests also cover partner requirements, equipment from the catalog and larger rectangular spaces.

## Item 19 verification

Show movement opens local illustrated steps for all seven current YouTube drills. Play video is optional. If the video is blocked, the steps stay available and the player can retry. The original hosted clips still play directly. Supported soccer drills also have local field diagrams; other drills can show the coach’s written instructions.

With YouTube requests blocked, both phone walkthroughs opened Glute bridges, read the two-second hold, tried the video and returned to the same set with eight reps. Inside–Outside Cone Touches showed three field diagrams and returned to its paused timer. Additional browser checks covered short landscape, reduced motion, focus restoration and hosted replay controls.

## Practice audio coach and item 20 progress

Start with audio unlocks the coach in the first tap. During practice the Audio coach switch can also enable guidance. Each timed interval waits for the spoken directions to end. A three-count leads to Go, which starts the clock at full duration. Five seconds left sounds different from a start. Repeat pauses work for the directions and a fresh countdown. Resume keeps the remaining time. Opening help, pausing or leaving the app cancels a pending start.

Guided warm-ups, timed sets, rest, changes of foot, new drills, cooldowns and the final save are automatic. A new open-ended exercise gets a one-minute round in audio mode. Reps open on the prescribed count with adjustments and Done. Manual mode keeps its existing controls. The closing celebration waits for the saved result.

The optional [KittenTTS 2 Nano pack](../scripts/field-voice/kitten-model.md) generates every instruction on the device, including custom drills. Start with audio or switch on Audio coach to download the model once (about 34 MB). Field settings → Coach voice offers Max by default, Danny and Serena. Changing voices remembers the selection without previewing it. The public model files can be cached for offline practice. Generated audio stays in the current session. If the pack is unavailable the player can retry or train silently. Browser tests cover audio timing, repeat, warm-up and cooldown, reps, rest, switching drills, help, interrupted playback and saving. Check the sound, pace and audio focus on actual phones as well.

On browsers with the [Audio Session API](https://www.w3.org/TR/audio-session/#audio-session-types), Field settings → Music & podcasts defaults to Pause. The player can choose Mix instead. The preference is stored locally. The coach requests a temporary interruption or mix only when a cue is ready. It keeps the request through the count-in, with a short timeout if the next cue is delayed. It releases on the end of Go, the end of a standalone cue, cancellation, a hidden page or an interruption. It never sends a play command to the other app.

On Chrome for Android, dynamic speech uses local WAV clips under [Chromium’s five-second transient media threshold](https://chromium.googlesource.com/chromium/src/+/HEAD/media/base/media_content_type.cc). This lets [Chrome request a temporary volume reduction](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/content/public/android/java/src/org/chromium/content/browser/AudioFocusDelegate.java). The four countdown words share a clip. Go uses its playback position. If media playback is unavailable before the first word, the coach can still use Web Audio. A partial instruction never restarts on its own.

For physical verification, start a podcast or music in another app, then explicitly start a guided practice. Listen for a clear briefing, an uninterrupted count and a return to the other audio after Go. Check one rest instruction, Repeat, pause mid-count, opening help and leaving the app. Try a headset and the phone speaker. Confirm manual start, changing settings and returning to the practice stay silent. The browser, operating system and other player ultimately decide whether audio pauses, gets quieter or continues unchanged.

## Item 21 verification

The coach prepares the first drill during the warm-up and the next set during work, including transitions with no rest. Only the current instruction can play. Preparing… appears after 400 ms so it does not flash between cached cues. The waveform and Listen label follow actual playback. A failed model run gets one retry within the original deadline before playback. Leaving, pausing, opening help or changing voices still cancels pending speech.

In muted phone layouts with Agility foundations, the time from tapping Skip after the warm-up countdown to starting the Glute bridges audio fell from 3.33 s to 33 ms in WebKit and from 3.43 s to 42 ms in Chromium. These are local measurements of the browser playback event. Skipping on the first word still took about 3.3 s because the instruction was still being generated. Delaying generation and then pausing left Toe Taps silent at 45 seconds in both browsers.

## Visual checks across the backlog

Keep the paper surfaces, serif headings and soccer field markings. Use terracotta for starting or selecting, green for progress and forward actions, amber for recoverable problems and red for exit or discard. Pair each color with a label or symbol. Use subtle gradients only where they help, such as a hint of more content in a scrolling filter row. Leave space around the cue and the action. Keep targets at least 44 pixels, the dock stable during transitions and focus intact under reduced motion.
