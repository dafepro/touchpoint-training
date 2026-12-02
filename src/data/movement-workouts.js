// Public editorial starter sessions. Coaching references support themes, not these exact doses.
// No media has been downloaded or approved for these drills.
const sources = {
  movement: { title: 'England Football: How to develop your players’ movement skills', url: 'https://learn.englandfootball.com/articles-and-resources/coaching/resources/2025/How-to-develop-your-players-movement-skills' },
  slalom: { title: 'FIFA: Agility training for better ball control', url: 'https://www.fifatrainingcentre.com/en/practice/grassroots/4-to-8/agility-training-for-better-ball-control.php' },
  coordination: { title: 'FIFA: Coordination and the game — session plan', url: 'https://www.fifatrainingcentre.com/media/native/test/FIFA_Session_Plan_Grassroots_049.pdf' },
  anticipation: { title: 'FIFA: Passing circuit — Defensive anticipation', url: 'https://www.fifatrainingcentre.com/en/practice/talent-coach-programme/press-and-regain/passing-circuit-defensive-anticipation.php' },
  endurance: { title: 'FIFA Youth Football: Physical preparation of young players (p. 140)', url: 'https://www.irishfa.com/media/14670/fifa-youth-football.pdf' },
  balance: { title: 'FIFA: Bring all the elements into the game', url: 'https://www.fifatrainingcentre.com/en/practice/grassroots/4-to-8/bring-all-the-elements-into-the-game.php' },
  mobility: { title: 'FIFA: Athleticism for young players — Dynamic Mobility', url: 'https://www.fifatrainingcentre.com/en/practice/training-perspectives/athleticism-for-young-players/athleticism-for-young-players-dynamic-mobility.php' },
  warmup: { title: 'FIFA: Ages 12–15 — Optimising warm-ups', url: 'https://www.fifatrainingcentre.com/en/practice/grassroots/grassroots-and-youth-football-essentials/grassroots-coaching-essentials/optimising-warm-ups-u12-to-u15.php' },
  defending: { title: 'The FA: Introducing defending', url: 'https://www.thefa.com/bootroom/resources/coaching/introducing-defending' },
  reaction: { title: 'FIFA: Teambuilding — session plan', url: 'https://www.fifatrainingcentre.com/media/native/test/FIFA_Session_Plan_Grassroots_033.pdf' },
  circuit: { title: 'FIFA: Orientation and the game — session plan', url: 'https://www.fifatrainingcentre.com/media/native/test/FIFA_Session_Plan_Grassroots_074.pdf' },
}

// Cues are presentation copy. Keep the versioned drill snapshots unchanged.
export const movementCuesByMedia = new Map()

function drill(key, title, cue, instructions, { tags, emphasis, length = 8, width = 6, equipment = ['cones'], participants = 1, outdoor = false, sets = 2, seconds = 45, reps, side = 'both', rest = 45 }) {
  const mediaId = `no-video-move-${key}`
  movementCuesByMedia.set(mediaId, { instructions, cue })
  return {
    id: `std-move-${key}`, title, instructions,
    mode: reps === undefined ? 'time' : 'reps', sets,
    ...(reps === undefined ? { durationSec: seconds } : { reps }), side, restSec: rest,
    media: { id: mediaId, status: 'unavailable' },
    metadata: {
      version: 1, registryVersion: 1, tags, physicalEmphasis: emphasis,
      requirements: {
        settings: outdoor ? ['outdoor'] : ['indoor', 'outdoor'], equipment,
        participants: { min: participants, max: participants, roles: [] },
        space: { lengthM: length, widthM: width },
      },
    },
  }
}
function warmup(key, length = 8, width = 6, participants = 1, outdoor = false) {
  return drill(`${key}-warmup`, 'Easy movement warm-up',
    'Walk for the first minute, then alternate gentle jogging, marching and side steps.',
    `Setup: Use a clear ${length} × ${width} m area, leaving room to slow down at its edges. Walk around for the first minute, then alternate gentle jogging, marching and side steps. If working with a partner, use separate halves of the area. Keep your shoulders relaxed and let the pace rise gradually. Easier: walk throughout. Pause if needed; finish feeling ready for the next block.`, { tags: ['futbol:mobility'], emphasis: ['mobility'], length, width, participants, outdoor, equipment: [], sets: 1, seconds: 180, rest: 30 })
}
function cooldown(key, length = 8, width = 6, participants = 1, outdoor = false) {
  return drill(`${key}-cooldown`, 'Easy walk and reset',
    'Walk comfortably, gradually slowing your steps and relaxing your breathing.',
    `Setup: Use the same clear ${length} × ${width} m area. Walk comfortably, gradually making your steps slower. If working with a partner, stay in separate halves. Keep your breathing relaxed. Easier: shorten the walk and rest seated if preferred. Finish with a drink break and choose one movement that felt smooth today.`, { tags: ['futbol:mobility'], emphasis: ['mobility'], length, width, participants, outdoor, equipment: [], sets: 1, seconds: 90, rest: 0 })
}
function workout(key, category, title, description, references, drills) {
  return { category, description, sources: references.map(name => sources[name]), assignment: { id: `std-move-${key}`, revision: 'v1', title, status: 'current', drills } }
}

export const movementWorkouts = [
  workout('direction', 'Agility', 'Agility: smooth changes of direction', 'A solo cone session for balanced turns and controlled changes of direction.', ['slalom', 'movement'], [
    warmup('direction', 10, 8),
    drill('direction-slalom', 'Wide slalom steps',
      'Walk a wide weave around the cones, then walk back outside the line. That round trip is one rep. Try an easy jog once the route feels comfortable.',
      'Setup: In a 10 × 8 m area, place four cones in a line 2 m apart. Walk a wide weaving path around them, then return outside the line. Progress to an easy jog when the route feels comfortable. Keep your steps short near each cone and turn your body towards the next opening. Easier: use only two cones and walk. One trip out and walk back is one repetition; take a breath before each new trip.', { tags: ['futbol:agility', 'futbol:change-of-direction'], emphasis: ['agility'], length: 10, width: 8, reps: 4, rest: 45 }),
    drill('direction-corners', 'Square corner turns',
      'Jog one side, slow to a walk before the corner and turn toward the next cone. Alternate clockwise and counterclockwise trips.',
      'Setup: Mark a 4 m square inside the 10 × 8 m area. Jog one side, slow to a walk before the corner and turn towards the next cone. Alternate clockwise and counterclockwise trips. Focus on slowing before the turn so you can leave it balanced. Easier: walk the whole route and round each corner broadly. Walk one full side whenever you need a reset.', { tags: ['futbol:agility', 'futbol:change-of-direction'], emphasis: ['agility', 'deceleration'], length: 10, width: 8, seconds: 45 }),
    drill('direction-choice', 'Choose your next gate',
      'Choose a different gate before you set off. Jog through, slow down beyond it and walk back outside the gates for one rep.',
      'Setup: Use six cones to make three 1 m gates in a shallow arc, each 3 m from a starting cone, inside the 10 × 8 m area. Before leaving the start, choose a different gate. Jog through it, slow in the clear space beyond and walk back outside the gates. Aim for a balanced turn and a clear route before you move. Easier: walk and choose between two gates. One outward trip and return is one repetition.', { tags: ['futbol:agility', 'futbol:scanning'], emphasis: ['agility'], length: 10, width: 8, reps: 4, rest: 45 }),
    cooldown('direction', 10, 8),
  ]),
  workout('coordination', 'Coordination', 'Coordination: feet, arms and rhythm', 'Simple solo movement patterns with no ladder, jumping or ball required.', ['coordination', 'movement'], [
    warmup('coordination'),
    drill('coordination-march', 'Opposite arm march',
      'March between the cones, swinging the opposite arm forward with each knee lift. Turn slowly at the end.',
      'Setup: Place two cones 4 m apart in an 8 × 6 m area. March between them, bringing the opposite arm forward with each knee lift. Turn slowly at the end. Keep your posture tall and choose a rhythm you can repeat. Easier: use small knee lifts and pause between steps. Walk normally for a few steps whenever the pattern becomes confusing.', { tags: ['futbol:coordination'], emphasis: ['coordination'], seconds: 40, rest: 30 }),
    drill('coordination-gates', 'Step through a rhythm lane',
      'Walk through the lane with two small steps between gates. Walk back outside for one rep. Lead with the other foot next trip.',
      'Setup: Make three 1 m wide gates with cones, spaced 1 m apart in an 8 × 6 m area. Walk through each gate with two small steps between gates. Walk back outside the lane. On the next trip lead with the other foot. Aim for even steps without touching a marker. Easier: use two gates and ignore the step count until the path is familiar. A trip through the lane and back counts as one repetition.', { tags: ['futbol:coordination'], emphasis: ['coordination'], reps: 6, rest: 40 }),
    drill('coordination-side', 'Side-step and face forward',
      'Side-step between cones facing forward, keeping your feet apart. At each end, stop and march twice before heading back.',
      'Setup: Place two cones 3 m apart inside the 8 × 6 m area. Face one direction and step sideways from cone to cone. At each end, stop, march twice in place, then travel back. Keep the feet apart rather than crossing them. Easier: shorten the travel to 2 m and pause after every step. Use a steady walking rhythm, then finish the set with a relaxed walk.', { tags: ['futbol:coordination', 'futbol:agility'], emphasis: ['coordination'], seconds: 40, rest: 40 }),
    cooldown('coordination'),
  ]),
  workout('acceleration', 'Acceleration', 'Acceleration: build speed and slow smoothly', 'Short solo runs for changing pace with a generous slowing zone; no sprint test or all-out efforts.', ['anticipation', 'movement'], [
    warmup('acceleration', 18, 6, 1, true),
    drill('acceleration-build', 'Walk into a gentle build-up',
      'Walk to 4 m, build to a comfortable jog by 9 m, then slow to a walk by 14 m. Walk back for one rep. Repeat when breathing feels easy.',
      'Setup: In an 18 × 6 m outdoor lane, place cones at 0, 4, 9 and 14 m. Walk to 4 m, build to a comfortable jog by 9 m, then gradually slow to walking by 14 m. Walk back beside the lane. Keep your arms moving comfortably and your steps under your body. Easier: alternate ordinary and brisk walking. One outward run and walk back is one repetition; wait until breathing is comfortable before repeating.', { tags: ['futbol:acceleration'], emphasis: ['acceleration', 'deceleration'], length: 18, width: 6, outdoor: true, reps: 4, rest: 60 }),
    drill('acceleration-brake', 'Slow inside the landing zone',
      'Jog to the middle cone and shorten your steps. Slow to a walk over the next 5 m, before the end cone. Walk back for one rep.',
      'Setup: Mark a start, a cone 5 m ahead and an end cone another 5 m beyond it, in the 18 × 6 m lane. Jog to the middle cone, then use several shorter steps to slow to a walk before the end cone. Walk back to restart. Focus on spreading the slowing action across the whole 5 m zone. Easier: begin with a brisk walk. One outward trip and return is one repetition; do not race the stopping distance.', { tags: ['futbol:acceleration', 'futbol:balance'], emphasis: ['deceleration'], length: 18, width: 6, outdoor: true, reps: 4, rest: 60 }),
    drill('acceleration-two-gears', 'Two comfortable gears',
      'Jog easily to 4 m, go a little quicker to 8 m, then slow over the last 6 m. Walk back for one rep. Keep both gears at talking pace.',
      'Setup: Use the same 18 × 6 m outdoor lane with cones at 0, 4, 8 and 14 m. Jog easily to 4 m, move a little quicker to 8 m, then ease down over the remaining 6 m. Walk back beside the lane and reset. Keep both gears controlled enough to talk in a short sentence. Easier: use walking and gentle jogging as the two gears. One trip and return counts as one repetition.', { tags: ['futbol:acceleration', 'futbol:coordination'], emphasis: ['acceleration', 'deceleration'], length: 18, width: 6, outdoor: true, sets: 1, reps: 4, rest: 60 }),
    cooldown('acceleration', 18, 6, 1, true),
  ]),
  workout('aerobic', 'Endurance', 'Endurance: easy movement intervals', 'A light outdoor introduction to sustaining comfortable movement, with walking built into every work block.', ['endurance'], [
    warmup('aerobic', 16, 12, 1, true),
    drill('aerobic-loop', 'Jog and walk the rectangle',
      'Jog one long side of the rectangle, then walk the next three. Round the corners and keep a pace where you can talk.',
      'Setup: Mark a 10 × 6 m rectangle inside a clear 16 × 12 m outdoor area. Jog one long side, walk the next three sides and repeat, rounding the corners. Keep a pace where you can speak comfortably. Easier: brisk-walk the long side and stroll the rest. Let the timer guide the block; there is no lap target. Rest longer between sets if needed.', { tags: ['futbol:endurance'], emphasis: ['aerobic-endurance'], length: 16, width: 12, outdoor: true, seconds: 90, rest: 60 }),
    drill('aerobic-path', 'Choose a steady route',
      'Jog easily toward one cone, then walk toward another. Alternate jogging and walking, slowing down before each broad turn.',
      'Setup: Put four cones well apart inside the 16 × 12 m outdoor area. Choose a cone, move towards it at an easy jog, then walk towards a different cone. Continue alternating jogging and walking with broad turns. Aim for steady breathing rather than reaching lots of cones. Easier: walk throughout. Choose your next route early and slow before changing direction.', { tags: ['futbol:endurance', 'futbol:scanning'], emphasis: ['aerobic-endurance'], length: 16, width: 12, outdoor: true, seconds: 90, rest: 60 }),
    drill('aerobic-finish', 'Comfortable continuous walk-jog',
      'Circle the rectangle with about ten easy jogging steps, then ten walking steps. Reverse direction for the second set.',
      'Setup: Return to the 10 × 6 m rectangle within the 16 × 12 m area. Alternate about ten comfortable jogging steps with ten walking steps as you circle it. Reverse direction for the second set after resting. Keep the effort easy enough that your final trip feels similar to your first. Easier: use five jogging steps or walk the whole time. Take extra walking steps whenever you need them.', { tags: ['futbol:endurance'], emphasis: ['aerobic-endurance'], length: 16, width: 12, outdoor: true, seconds: 60, rest: 60 }),
    cooldown('aerobic', 16, 12, 1, true),
  ]),
  workout('ball-endurance', 'Ball endurance', 'Ball endurance: move at an easy rhythm', 'Use a ball to sustain light movement; the aim is a repeatable pace, with no speed or touch-count target.', ['endurance', 'slalom'], [
    warmup('ball-endurance', 14, 10, 1, true),
    drill('ball-endurance-loop', 'Easy dribbling loop',
      'Dribble around the rectangle at a walk or gentle jog. Keep the ball within a step as you take wide corners. Reverse direction for set two.',
      'Setup: Mark an 8 × 4 m rectangle inside a clear 14 × 10 m outdoor area and use one ball. Dribble around it at a comfortable walk or gentle jog. Walk one full side whenever needed. Keep the ball within a step and round the corners widely. Easier: walk throughout and stop the ball before each corner. Change direction for the second set after resting.', { tags: ['futbol:endurance', 'futbol:dribbling'], emphasis: ['aerobic-endurance'], length: 14, width: 10, equipment: ['cones', 'ball'], outdoor: true, seconds: 75, rest: 60 }),
    drill('ball-endurance-cruise', 'Cruise out and walk back',
      'Dribble gently to the far cone. Walk around it, then walk-dribble back beside the path you took out.',
      'Setup: Put two cones 8 m apart inside the 14 × 10 m area. Dribble gently to the far cone, walk around it and walk-dribble back outside the outward path. Repeat at your own rhythm. Aim for a pace that leaves enough attention to look ahead between touches. Easier: shorten the route to 5 m and walk both ways. Pause with the ball stopped whenever you want a reset.', { tags: ['futbol:endurance', 'futbol:dribbling'], emphasis: ['aerobic-endurance'], length: 14, width: 10, equipment: ['cones', 'ball'], outdoor: true, seconds: 75, rest: 60 }),
    drill('ball-endurance-tour', 'Gate tour at talking pace',
      'Dribble through a gate, take several walking touches, then choose a different gate. Slow down if your touches feel rushed.',
      'Setup: Make three 1 m gates, spaced at least 3 m apart, inside the 14 × 10 m area. Dribble through any gate, take several walking touches and select a different gate. Keep your breathing comfortable and your route clear. Easier: use two gates and walk throughout. There is no gate-count target; slow down if touches become rushed, then end with the ball stopped under control.', { tags: ['futbol:endurance', 'futbol:dribbling', 'futbol:scanning'], emphasis: ['aerobic-endurance'], length: 14, width: 10, equipment: ['cones', 'ball'], outdoor: true, seconds: 60, rest: 60 }),
    cooldown('ball-endurance', 14, 10, 1, true),
  ]),
  workout('balance', 'Balance', 'Balance: steady support and controlled steps', 'A low-impact solo session for body control on both sides, with the free foot always available for support.', ['movement', 'balance'], [
    warmup('balance', 6, 6),
    drill('balance-hold', 'Brief single-leg balances',
      'Balance on the leg shown for this set. Lift the other foot just above the ground, hold briefly, then set it down and reset.',
      'Setup: Stand in a clear 6 × 6 m area. Use the leg shown for this set as your support leg. Lift the other foot just above the ground, hold briefly, then put it down and reset. Repeat at your own pace during the timer. Keep a soft support knee and look at a fixed point ahead. Easier: keep the free toes on the floor as a light support. The left and right sets each practise one support leg.', { tags: ['futbol:balance'], emphasis: ['balance'], length: 6, width: 6, equipment: [], side: 'each', sets: 1, seconds: 25, rest: 30 }),
    drill('balance-clock', 'Small clock touches',
      'Stand on the leg shown for this set. Tap the free toes forward, sideways, then back. Reset both feet after all three taps for one rep.',
      'Setup: In a clear 6 × 6 m area, stand on the leg shown for this set. Use the free toes to tap a small step forward, sideways and back; reset both feet after the three taps. Aim for a steady body while the free foot moves. Easier: put weight on both feet after every tap and keep the reach very short. One sequence of three taps is one repetition. Practise the other support leg in its own set.', { tags: ['futbol:balance', 'futbol:coordination'], emphasis: ['balance'], length: 6, width: 6, equipment: [], side: 'each', sets: 1, reps: 4, rest: 30 }),
    drill('balance-step', 'Step, settle and turn',
      'Walk three steps and pause on both feet. At the cone, make a quarter-turn, settle, then turn again to walk back. Alternate turning directions.',
      'Setup: Place two cones 3 m apart in the 6 × 6 m area. Walk three steps towards the far cone, pause with both feet on the ground, then continue. At the cone, make a slow quarter-turn, settle, and turn again to walk back. Keep control before taking the next step. Easier: pause after each step and make smaller turns. Alternate the direction of your turns and finish with an ordinary walk.', { tags: ['futbol:balance', 'futbol:change-of-direction'], emphasis: ['balance', 'coordination'], length: 6, width: 6, seconds: 40, rest: 30 }),
    cooldown('balance', 6, 6),
  ]),
  workout('mobility', 'Mobility', 'Mobility: an easy movement warm-up', 'A short standalone movement session or preparation for easy ball practice, using comfortable ranges throughout.', ['mobility', 'warmup'], [
    warmup('mobility', 6, 6),
    drill('mobility-ankles', 'Gentle ankle rocks',
      'Rock gently toward your front foot with its heel down, then return upright and pause. Switch the forward foot each rep.',
      'Setup: Stand in a clear 6 × 6 m area with one foot a small step ahead. Slowly move your weight towards the front foot while keeping its heel down, then return. Alternate the forward foot after each repetition. Keep the motion small and comfortable. Easier: use a shorter stance and a smaller weight shift. One forward-and-back rock is one repetition; pause upright between movements.', { tags: ['futbol:mobility', 'futbol:balance'], emphasis: ['mobility'], length: 6, width: 6, equipment: [], sets: 1, reps: 8, rest: 30 }),
    drill('mobility-side', 'Small side weight shifts',
      'Shift your weight to one side with a small knee bend, then return to the middle for one rep. Keep both feet grounded and alternate sides.',
      'Setup: In the 6 × 6 m area, stand with feet a little wider than your hips. Slowly shift weight towards one side with a small knee bend, come back to the middle, then switch sides. Keep your chest comfortably upright and both feet on the ground. Easier: narrow the stance and reduce the bend. Each shift out and back counts as one repetition; alternate sides without forcing the range.', { tags: ['futbol:mobility'], emphasis: ['mobility'], length: 6, width: 6, equipment: [], sets: 1, reps: 8, rest: 30 }),
    drill('mobility-turns', 'March and open the hips',
      'March slowly, lift one knee, open it gently to the side and lower the foot. Take two marching steps, then repeat on the other side.',
      'Setup: Use the clear 6 × 6 m area. March slowly in place, then lift one knee a little and gently open it to the side before putting the foot down. Take two ordinary marching steps and repeat on the other side. Keep the movement slow enough to stay balanced. Easier: leave the toes close to the ground and make a small outward step. One opening movement is one repetition. Finish with a relaxed walk around the area.', { tags: ['futbol:mobility', 'futbol:coordination'], emphasis: ['mobility', 'coordination'], length: 6, width: 6, equipment: [], sets: 1, reps: 8, rest: 30 }),
  ]),
  workout('defensive-movement', 'Defensive movement', 'Defending: lateral steps and recovery routes', 'Solo movement rehearsal for staying balanced, moving sideways and returning towards a goal.', ['defending', 'movement'], [
    warmup('defensive-movement', 10, 8),
    drill('defensive-movement-shuffle', 'Side-step between markers',
      'Face forward and take small side steps toward one cone. Settle, then head to the other cone, keeping your knees soft and your feet apart.',
      'Setup: Place two cones 4 m apart in a 10 × 8 m area. Start between them facing forward. Take small side steps towards one cone, settle, then move towards the other. Keep a comfortable knee bend and avoid crossing your feet during the side steps. Easier: walk sideways with a full pause between steps. Stay controlled rather than trying to reach the most cones; walk normally for a reset whenever needed.', { tags: ['futbol:defending', 'futbol:agility'], emphasis: ['lateral-movement', 'balance'], length: 10, width: 8, seconds: 30, rest: 45 }),
    drill('defensive-movement-approach', 'Approach, slow and angle',
      'Walk or jog toward the cone. Slow about 2 m away and settle with one foot slightly ahead. Walk back and lead with the other foot next trip.',
      'Setup: Place a target cone 5 m from a start cone in the 10 × 8 m area. Walk or jog towards the target, slow down about 2 m away and settle with one foot slightly ahead of the other. Walk back and alternate the leading foot on the next trip. Aim for a position from which you could move either way. Easier: walk throughout. One approach and return is one repetition; the cone is a position cue, not a tackle target.', { tags: ['futbol:defending', 'futbol:balance'], emphasis: ['deceleration', 'balance'], length: 10, width: 8, reps: 4, rest: 45 }),
    drill('defensive-movement-recover', 'Turn and recover to the gate',
      'Look over your shoulder, turn and jog toward the gate. Slow before it and walk back for one rep. Turn the other way next time.',
      'Setup: Make a 2 m gate with cones and place a start cone 5 m ahead of it, all inside the 10 × 8 m area. Begin at the start cone facing away from the gate. Look over a shoulder, turn and jog towards the gate, slowing before reaching it. Walk back and alternate turning directions. Focus on checking the route before moving. Easier: walk the whole route. One turn, recovery and walk back is one repetition.', { tags: ['futbol:defending', 'futbol:scanning', 'futbol:change-of-direction'], emphasis: ['agility'], length: 10, width: 8, reps: 4, rest: 45 }),
    cooldown('defensive-movement', 10, 8),
  ]),
  workout('reaction', 'Partner reaction', 'Reaction: read a partner and move', 'Two-person, non-contact movement games with clear roles and short turns.', ['reaction', 'movement'], [
    warmup('reaction', 10, 8, 2),
    drill('reaction-mirror', 'Mirror a partner',
      'Mirror your partner’s sideways walk along your own line, keeping the 3 m gap. Swap who leads after each set.',
      'Setup: Two people stand facing each other about 3 m apart in a 10 × 8 m area. Use four cones to mark two parallel 4 m lines, one per person. The leader walks sideways along their line; the follower mirrors the direction along the other line. Swap leader after each set. Keep your eyes on the leader while maintaining the gap. Easier: use slow single steps and pause before changing direction. Each person leads one set.', { tags: ['futbol:agility', 'futbol:coordination'], emphasis: ['reaction', 'lateral-movement'], length: 10, width: 8, participants: 2, seconds: 30, rest: 45 }),
    drill('reaction-point', 'Point to the gate',
      'Wait for the point, then walk or jog through that gate. Slow down and walk back for one rep. Swap caller and mover after each set.',
      'Setup: Make two 1 m gates 3 m apart in a 10 × 8 m area. One player starts 3 m in front of them; the caller stands to the side, outside the running route. The caller points to a gate, and the player walks or jogs through it, slows, then walks back. Swap roles after each set. Focus on seeing the signal before starting. Easier: call the gate name as well and walk. One outward trip and return is one repetition.', { tags: ['futbol:agility', 'futbol:scanning'], emphasis: ['reaction'], length: 10, width: 8, participants: 2, reps: 4, rest: 45 }),
    drill('reaction-traffic', 'Partner traffic lights',
      'Follow your partner’s calls. Jog easily on green, walk on yellow and slow to a stop over several steps on red. Swap roles each set.',
      'Setup: Mark a 5 × 4 m rectangle inside the 10 × 8 m area. One player moves inside; a caller stays outside and uses green for easy jogging, yellow for walking and red for a gradual stop. Allow several steps to slow and several seconds between calls. Swap roles after each set. Keep your attention on the next signal and the space ahead. Easier: use walking and stopping only. Each person takes one moving turn; finish each set with a walk.', { tags: ['futbol:agility', 'futbol:acceleration'], emphasis: ['reaction', 'deceleration'], length: 10, width: 8, participants: 2, seconds: 40, rest: 45 }),
    cooldown('reaction', 10, 8, 2),
  ]),
  workout('mixed', 'Mixed conditioning', 'Mixed conditioning: an easy soccer circuit', 'A solo session combining different movement patterns and easy ball travel with generous resets.', ['circuit', 'coordination', 'endurance'], [
    warmup('mixed', 14, 10, 1, true),
    drill('mixed-travel', 'Jog, side-step and walk',
      'Jog the first long side, side-step the short side and walk the last two sides. Take wide corners and reverse direction for set two.',
      'Setup: Mark an 8 × 4 m rectangle inside a clear 14 × 10 m outdoor area. Jog the first long side, side-step along the short side, then walk the remaining two sides. Repeat and reverse direction after resting for the second set. Keep the side steps slow enough to avoid crossing your feet. Easier: walk all sides, keeping just a few sideways steps. Use wide corners and settle before changing movement.', { tags: ['futbol:endurance', 'futbol:coordination'], emphasis: ['aerobic-endurance', 'coordination'], length: 14, width: 10, outdoor: true, seconds: 60, rest: 60 }),
    drill('mixed-ball', 'Ball travel with a movement reset',
      'Dribble to the far cone and stop the ball. Side-step three small steps away and back, then walk-dribble to the start.',
      'Setup: Put two cones 6 m apart inside the 14 × 10 m area and use one ball. Dribble at an easy pace to the far cone and stop the ball. Take three small side steps away and back, then walk-dribble to the start. Aim for a smooth change between ball travel and body movement. Easier: walk throughout and replace side steps with marching in place. Repeat at your own pace, with no trip target.', { tags: ['futbol:endurance', 'futbol:dribbling', 'futbol:coordination'], emphasis: ['aerobic-endurance', 'coordination'], length: 14, width: 10, equipment: ['cones', 'ball'], outdoor: true, seconds: 60, rest: 60 }),
    drill('mixed-route', 'Build your three-movement route',
      'Walk the first side, jog the second and side-step the third. Pause at each cone to face the next side. Reverse direction for set two.',
      'Setup: Place three cones in a triangle with sides about 4 m long inside the 14 × 10 m area. Walk the first side, jog the second, then take small side steps on the third. Pause at each cone to face the next route. Keep the whole sequence at an easy, repeatable pace. Easier: walk every side and add one brief two-foot balance pause at each cone. Reverse direction after the rest for the second set.', { tags: ['futbol:endurance', 'futbol:agility', 'futbol:coordination'], emphasis: ['aerobic-endurance', 'coordination'], length: 14, width: 10, outdoor: true, seconds: 60, rest: 60 }),
    cooldown('mixed', 14, 10, 1, true),
  ]),
]
