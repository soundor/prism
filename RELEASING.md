# Releasing

How Soundor Prism is released and how
[prism.soundor.dev](https://prism.soundor.dev) is deployed.

## Releases

Like Orbit, Prism uses Release Please. Conventional Commits that touch
`apps/plugin` drive the release pull request, which updates the plugin version
and changelog.

Merging the release pull request creates a draft. The **Release** workflow
verifies the tag, builds and validates the Linux x86-64 and Windows x64 zips,
attaches them with `SHA256SUMS` and their attestations, then publishes and
deploys the site from that tag. The site links directly to the matching zips.
If a draft needs to be finished after a failed run, rerun the failed jobs or
dispatch **Release** with its tag.

If using the default GitHub token, enable **Allow GitHub Actions to create
and approve pull requests** in the repository settings. To trigger CI on
release pull requests, configure a `RELEASE_PR_TOKEN` from an app or user with
permission to create the pull request and release.

## The website and CI

To deploy the website, select **GitHub Actions** as the source in
**Settings → Pages**, then run the **Website** workflow. The **Verify**
workflow checks pull requests and builds the VST3 on Linux and Windows,
validated by [pluginval](https://github.com/Tracktion/pluginval) at its
strictest level.

Either social preview image in [`assets/brand/social`](assets/brand/social)
can be the repository's GitHub social card.
