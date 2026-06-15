# Profile

The local profile file controls reusable defaults for this skill.

Default profile path:

```text
~/.xhs-fat-publisher/profile.json
```

Fields:

- `author_name`: optional author label for generated metadata.
- `default_tags`: array of default tags appended during build.
- `default_title_prefix`: optional prefix for generated title candidates.
- `browser_profile_dir`: persistent Playwright profile directory.
- `workspace_dir`: default output workspace for generated packages.
- `image_mode`: `reuse` or `generate`.
- `max_images`: default max image count when generating placeholders.

Command line flags override profile values for the current run.
