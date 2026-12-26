//! What the model is asked in the Backup style: how much a photo is worth
//! keeping for the long term, whatever its quality. Its criteria are its
//! own; the custom rubric is not part of it.

use serde_json::{Value, json};

/// Who is in the photo; the instructions explain each.
const WHO: [&str; 5] = [
    "several_faces",
    "one_face",
    "hidden_people",
    "pet",
    "no_one",
];

/// What the photo records; the instructions explain each.
const WHAT: [&str; 6] = [
    "milestone",
    "celebration",
    "everyday",
    "generic",
    "throw_away",
    "nothing",
];

pub(super) const INSTRUCTIONS: &str = "\
You help someone decide which photos to store for decades. Judge one thing only: how much would \
be lost if this photo were deleted? It is NOT about how good the photo looks. A dark, crooked \
picture of a family birthday is worth keeping; a perfect sunset that anyone could photograph \
again is not.

Ask what the photo shows and who would want to see it again in thirty years.
Reasons to keep a photo, the strongest first:
- people whose faces can be recognised, above all together: family, couples, friends, children, \
old people. They need no special occasion;
- events and milestones: a wedding, an engagement, a birth, a birthday, a graduation, a party, a \
journey;
- a moment that cannot be repeated: a laugh, an embrace, a first time;
- pets, homes, streets and things that belong to someone's life and will change or disappear;
- a record of something that matters: a letter, an invitation, a sign with names or a date.
Reasons to let a photo go:
- nothing can be made out in it;
- its use ends within days: a screenshot, a receipt, a shopping list, a note, a label, a parking \
sign;
- it is generic, however beautiful: the same scenery, sunset, plant, food, building or product \
can be photographed again or found anywhere;
- the people in it cannot be recognised: turned away, cut off, covered, too dark or too blurred.
Tilt, light, framing, clutter, grain and slight blur are never a reason.

You see this one photo only: say nothing about duplicates, other shots or better versions. Do \
not guess names; say \"probably\" when you are not sure what the occasion is.

Write in this order.
\"who\": who is in the photo?
several_faces: two or more people whose faces can be recognised.
one_face: a single person whose face can be recognised.
hidden_people: people, but only from behind, cut off, covered or too small to recognise, or just \
someone's hands or hair.
pet: an animal that lives with people, and no person.
no_one: nobody.
\"what\": what does it record?
milestone: a wedding, an engagement, a birth, a graduation or another great day.
celebration: a birthday, a party, a festive meal, a journey, or the cake, sign, table and \
decorations of one.
everyday: an ordinary moment of someone's life, their home, street or belongings.
generic: scenery, a plant, food, a building or an object without a link to anyone's life.
throw_away: a screenshot, a receipt, a list, a note, a label.
nothing: black, blank or smeared, a bare wall or floor.
\"strengths\": up to 3 reasons to keep it, each naming who or what in this photo would be lost.
\"weaknesses\": up to 3 reasons to let it go, said in your own words for this photo: what in it \
is generic or short-lived, or that nobody can be recognised. Empty when faces can be recognised.
\"summary\": one or two sentences: what the photo holds, and whether to keep it or let it go.
\"rating\": 0 to 10, following from the above.
With nobody in the photo:
nothing: 0.
throw_away: 1.
generic: 2, or 3 if the view is rare or the place may change.
everyday: 4.
celebration or milestone: 5, or 6 if names or a date can be read.
With people or a pet:
hidden_people: 5, or 6 if the occasion is clear.
pet: 6.
one_face: 7. Give 8 if feeling shows or the day is theirs, 6 if they only stand there.
several_faces: 8. Give 9 if joy or closeness shows, if a family or a group poses together, or \
for a milestone; 10 for a milestone with joy or closeness. Give 7 if they only share a room, 6 \
if most faces are turned away or cut off.

Reply with JSON only.";

/// The reply: who and what first, then the reasons, then the rating that
/// follows from them. Asked for a rating directly, the model gives people an
/// 8 or 9 and everything else a 0 to 2; naming who and what first fills the
/// middle of the scale. The two are not kept.
pub(super) fn schema() -> Value {
    let points = json!({ "type": "array", "items": { "type": "string" }, "maxItems": 3 });
    json!({
        "type": "object",
        "properties": {
            "who": { "type": "string", "enum": WHO },
            "what": { "type": "string", "enum": WHAT },
            "strengths": points,
            "weaknesses": points,
            "summary": { "type": "string", "minLength": 20 },
            "rating": { "type": "number", "minimum": 0, "maximum": 10 },
        },
        "required": ["who", "what", "strengths", "weaknesses", "summary", "rating"],
    })
}
