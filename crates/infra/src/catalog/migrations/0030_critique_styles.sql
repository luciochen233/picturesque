-- A photo has one critique per style (`critique:<style>`), where it had one
-- in all. The stored ones become those of the style they were made for, the
-- one in the settings; critiques in an earlier style are recognized by their
-- rubric and stay outdated.

UPDATE analysis SET analyzer = 'critique:' || coalesce(
    (SELECT json_extract(value, '$.critic.preset') FROM setting
     WHERE key = 'settings'
       AND json_extract(value, '$.critic.preset') IN ('professional', 'amateur', 'beginner')),
    'professional')
WHERE analyzer = 'critique';
