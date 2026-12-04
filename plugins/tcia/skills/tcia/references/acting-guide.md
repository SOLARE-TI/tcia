# Acting guide

How TCIA characters act: the tone of the story, the temperament of each character, emotions and their intensity, who looks at whom, and the camera. All ids below exist in `catalog.json`. The tone, temperaments, shots and the emotions `determined`, `tender` and `embarrassed` need `"tcia": 2`.

## Choosing the tone

`meta.tone` tells the engine how much to exaggerate. Pick it from the request; when the user names a tone, use that one.

| Tone | Pick it when | What the engine does | Gags |
|---|---|---|---|
| `comedy` | The story is meant to make people laugh, or the request says nothing about tone | Full squash and stretch, big takes, every cartoon effect | At least one per scene |
| `adventure` | Challenges, races, rescues, feats | Less squash; cartoon effects only at intensity 3; fewer speed lines | At least one per scene |
| `tender` | Affection, friendship, family, a gift, a reunion | Soft, natural acting; no cartoon effects; slow close-ups | Optional, always kind |
| `drama` | A loss, a farewell, a serious conflict | The most restrained acting; no cartoon effects; slow close-ups | Optional, always kind |

- Without `meta.tone` the story is `comedy`.
- Horror or suspense becomes `drama`: keep the tension, no scares, and tell the user. A love story is `tender`.
- With `tender` and `drama`, each scene has a dramatic moment instead of a gag: who feels what, and the beat that shows it.
- In every tone: family friendly, no real violence, no mocking groups of people, nothing for adults only. An ending may be bittersweet or hopeful, never cruel, dark or a punishment.
- Natural effects (`droop`, `tears`, `sweat_drops`, `tremble`, `blush`) show in every tone. Cartoon effects (`bounce`, `sparkles`, `tear_streams`, `red_face`, `shake`, `steam`, `jump_back`, `jaw_drop`, `eyes_pop`, `pale_face`, `hair_stand`) show always with `comedy`, only at intensity 3 with `adventure`, and never with `tender` or `drama`.

## Temperaments

`temperament` is how a character carries themselves all story long: at rest, while acting and when walking. It does not change from scene to scene. Without it, each kind has its own: `boy`, `girl`, `dog` and `bird` are `energetic`; `man`, `woman`, `old_man`, `old_woman` and `cat` are `calm`.

| Temperament | At rest | Tics and gaze | Walk | Good for |
|---|---|---|---|---|
| `energetic` | Upright, loose arms | Shifts weight, taps a foot, looks around often | Bouncy, feet lift high | The one who rushes in, a lively kid or puppy |
| `calm` | Straight and still | Few tics, slow breathing, a steady gaze | Smooth | The wise one, the steady friend |
| `shy` | Head low, hands together in front | Looks at the speaker, then looks away; does not nod | Short steps | The newcomer, the quiet one |
| `grumpy` | Arms crossed, head a little low | Sighs and tilts the head; turns the head only halfway | Heavy, little arm swing | The keeper who complains, the cranky neighbor |
| `proud` | Chest out, chin up, hands on the hips | Settles back into the pose; looks with the chin up | Wide arm swing | The rival, the show-off |
| `clumsy` | Arms a little open and uneven | Wobbles off balance now and then | Uneven: one leg lifts higher | The sidekick, the one who trips |

- Dogs and cats show their temperament with the tail, the ears and the height of the head; birds with the tail, the head and the rhythm of their hops.
- Choose it from the character's role, not from one scene. A moment of feeling is an emotion: a `proud` character can be `embarrassed` for a beat.
- Different temperaments side by side read better than two alike: a `shy` girl next to an `energetic` boy.
- When the user describes a character's manner ("a grumpy old man", "una perra tranquila"), that is the temperament.

## Intensities and emotions

| Intensity | Reads as | Use it for |
|---|---|---|
| 1 | Natural: a face you could see in real life | Most beats and quiet feelings |
| 2 | Clear: the body joins in, with the torso, the arms and the walk | A feeling that matters to the scene |
| 3 | Caricature: another face and the strongest effects | The peak. With `comedy`, only for the gag; with the other tones, at most one per scene |

A reaction beat follows the same scale: at 1 only the head and the eyes move, at 2 the torso and the arms join, at 3 it is a full take.

Each emotion changes the face, the body and the walk. The arm pose of `tender` and `embarrassed` shows from intensity 2.

| Emotion | 1 | 2 | 3 | Body and walk |
|---|---|---|---|---|
| `happy` | `smile` | `grin` | `grin`, `bounce`, `sparkles` | Chest and head up; springy steps, big arm swing |
| `sad` | `sad`, `droop` | `sad`, `droop`, `tears` | `sob`, `droop`, `tear_streams` | Leans forward, head low, arms hanging; short, dragging steps |
| `angry` | `annoyed` | `furious` | `furious`, `red_face`, `shake`, `steam` | Leans forward, head low, fists; heavy, stiff steps |
| `surprised` | `wide` | `shocked`, `jump_back` | `shocked`, `jump_back`, `jaw_drop`, `eyes_pop` | Leans back, head up, arms a little open |
| `scared` | `worried` | `worried`, `sweat_drops`, `tremble` | `terrified`, `tremble`, `sweat_drops`, `pale_face`, `hair_stand` | Crouches a little, leans back, hands before the chest; quick, short steps |
| `determined` | `focused` | `focused` | `fierce` | Leans forward, chin down, fists; long steps |
| `tender` | `soft` | `soft`, `blush` | `adoring`, `blush` | Head tilted, hands together on the chest; soft steps |
| `embarrassed` | `sheepish`, `blush` | `sheepish`, `blush`, `sweat_drops` | `mortified`, `blush`, `sweat_drops` | Head low, shoulders up, a hand behind the head; short steps |
| `neutral` | `neutral` | `neutral` | `neutral` | No change |

The cartoon effects in this table follow the tone: with `drama`, `sad` 3 shows `sob` and `droop` but no `tear_streams`.

## Emotion arcs

- Every change of emotion has a reason in the story: an event, a line, a look. Put the reaction right after its cause and give it a `target`.
- Plan the arc of each main character across the scenes: how they start (the `emotion` of the cast), where they turn, how they end. A farewell might go `sad` 1, `sad` 2, `determined` 1, `tender` 2, `happy` 1.
- Climb, do not jump: 1, then 2, and 3 only at the peak.
- Feelings can mix at the end: `tender` or `happy` 1 after a sad scene makes a bittersweet or hopeful ending.
- The last beat of each ending shows how the main character feels now.
- `neutral` is a pause or a deadpan face; use it rarely.

## Who looks at whom

The engine does it on its own; you do not script gazes.

- The speaker looks at the `target` of the beat; without one, at the nearest character in front.
- Listeners look at the speaker while the balloon is on screen. Before it goes, a listener who is `happy`, `tender`, `neutral` or `determined` nods; a `shy` one looks away instead.
- When someone walks, runs, jumps, falls, gives, hugs, points or picks something up, the others watch.
- Otherwise each character looks around in their temperament's way.

So give `talk`, `point`, `give`, `hug` and reaction beats a `target` whenever it matters who they address.

## Shots

The camera moves on its own: it frames every group of beats, moves smoothly and never cuts. At the end of each scene it goes back to `wide`, so decisions and endings are always seen whole.

| Shot | Scale | What it shows |
|---|---|---|
| `wide` | 1 | The whole stage |
| `medium` | 1.3 | The characters of the beat, for example a speaker and who they talk to |
| `close` | 1.75 | One character, for a reaction or an emotional moment |

Without `shot`, the camera chooses:

- `wide` for walks, runs, entrances and exits, falls, high jumps, and three or more characters at once;
- `close` on a reaction at intensity 3 (with `comedy`, also `surprised` or `scared` at 2);
- `medium` on a line, framing the speaker and the `target`; with `tender` or `drama`, `close` on a speaker who feels something at intensity 2 or 3;
- otherwise, the shot it already had.

When to write `shot`:

- Most beats: leave it out and let the camera choose.
- `close` for the one moment of the scene that must be felt: a hug, a goodbye line, a quiet reaction at intensity 1 or 2 that the camera would not pick.
- `wide` when the place matters more than the faces.
- `medium` to keep two characters together during a conversation.
- One `shot` per group of beats (a beat and the ones with `together` after it); a reaction beat may carry it.
- There is no free zoom or pan: ask for `close` or `wide`.

```json
{ "actor": "lina", "action": "hug", "target": "canela", "emotion": "tender", "intensity": 2, "shot": "close" }
```
