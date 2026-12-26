//! Finding a camera or lens by a part of its name.

/// Whether a camera's or lens's displayed `name` contains `wanted`, however
/// the two are spelled: case, spaces, `-` and `_` do not count, so `z8` finds
/// "Nikon Z 8" and `iphone` every iPhone.
///
/// A digit at an end of `wanted` must be the end of its number in `name`:
/// `z5` does not find "Nikon Z 50", nor `50mm` a 150mm lens. Text without a
/// letter or digit finds nothing.
pub fn name_matches(name: &str, wanted: &str) -> bool {
    if !is_searchable(wanted) {
        return false;
    }
    let wanted: Vec<char> = letters(wanted).map(|(_, c)| c).collect();
    let starts_with_digit = wanted.first().is_some_and(|c| c.is_numeric());
    let ends_with_digit = wanted.last().is_some_and(|c| c.is_numeric());
    let original: Vec<char> = name.chars().collect();
    let digit_at = |i: Option<usize>| {
        i.and_then(|i| original.get(i))
            .is_some_and(|c| c.is_numeric())
    };
    let name: Vec<(usize, char)> = letters(name).collect();
    name.windows(wanted.len()).any(|part| {
        // Neighbours in the name as written: the `-` of "24-70mm" keeps
        // its two numbers apart.
        let starts = part[0].0;
        let ends = part[part.len() - 1].0;
        part.iter().map(|(_, c)| c).eq(&wanted)
            && !(starts_with_digit && digit_at(starts.checked_sub(1)))
            && !(ends_with_digit && digit_at(Some(ends + 1)))
    })
}

/// Whether [`name_matches`] can find anything with `wanted`.
pub fn is_searchable(wanted: &str) -> bool {
    wanted.chars().any(char::is_alphanumeric)
}

/// The characters that count, in lower case, each with the position (in
/// characters) of the one it comes from.
fn letters(text: &str) -> impl Iterator<Item = (usize, char)> + '_ {
    text.chars()
        .enumerate()
        .filter(|(_, c)| !(c.is_whitespace() || matches!(c, '-' | '_')))
        .flat_map(|(i, c)| c.to_lowercase().map(move |c| (i, c)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_match_whatever_their_spelling() {
        // (name, wanted, matches)
        let cases = [
            ("Nikon Z 8", "z8", true),
            ("Nikon Z 8", "Z 8", true),
            ("Nikon Z 8", "nikon z_8", true),
            ("Nikon Z 8", "z9", false),
            ("Apple iPhone 16 Pro", "iphone", true),
            ("Apple iPhone 16 Pro", "iPhone 16", true),
            ("Apple iPhone 16 Pro", "16 pro", true),
            ("Apple iPhone 16 Pro", "iphone 1", false),
            ("Apple iPhone 16 Pro", "6 pro", false),
            ("Sony ILCE-7M4", "ilce 7m4", true),
            // Numbers are whole.
            ("Nikon Z 50", "z5", false),
            ("Nikon Z 5", "z5", true),
            ("Nikon Z 5_2", "z5", true),
            ("NIKKOR Z 50mm f/1.8 S", "50mm", true),
            ("NIKKOR Z 50mm f/1.8 S", "z 5", false),
            ("EF150mm f/2.8", "50mm", false),
            // A later place in the name counts too.
            ("150mm and 50mm", "50mm", true),
            ("NIKKOR Z 24-70mm f/2.8 S", "24-70", true),
            ("NIKKOR Z 24-70mm f/2.8 S", "70mm", true),
            ("NIKKOR Z 24-70mm f/2.8 S", "24-7", false),
            ("Canon", "canon eos", false),
            ("", "z8", false),
            // Nothing to look for.
            ("Nikon Z 8", "", false),
            ("Nikon Z 8", " -_ ", false),
        ];
        for (name, wanted, matches) in cases {
            assert_eq!(
                name_matches(name, wanted),
                matches,
                "{wanted:?} in {name:?}"
            );
        }
    }

    #[test]
    fn text_without_letters_or_digits_is_not_searchable() {
        for (wanted, searchable) in [
            ("z8", true),
            ("8", true),
            ("", false),
            (" - _", false),
            ("/.", false),
        ] {
            assert_eq!(is_searchable(wanted), searchable, "{wanted:?}");
        }
    }
}
