# Profile

The local profile file controls reusable defaults for this skill.

Default profile path:

```text
~/.xhs-fat-publisher/profile.json
```

Fields:

- `author_name`: reserved field; the current script does not use it.
- `default_tags`: array of default tags appended during build.
- `default_title_prefix`: optional prefix for generated title candidates.
- `browser_profile_dir`: persistent Playwright profile directory.
- `workspace_dir`: default output workspace for generated packages.
- `image_mode`: reserved field; the script does not use it. A nonempty `--image-dir` selects existing images; otherwise it creates solid-color placeholders.
- `max_images`: default max image count when generating placeholders.

Only implemented flags override their corresponding behavior; there is no generic profile-field override mechanism. Keep profile paths and session data private.
