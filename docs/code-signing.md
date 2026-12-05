# Code signing policy

Free code signing provided by [SignPath.io](https://signpath.io), certificate
by [SignPath Foundation](https://signpath.org).

Argus for Windows is signed through the SignPath Foundation's program for open
source projects. The certificate is issued to SignPath Foundation, so Windows
names "SignPath Foundation" as the publisher of the installer. The Microsoft
Store build is signed by Microsoft when it is published to the Store.

## What gets signed

Only the Windows installer (`Argus-<version>-x64.msi`) attached to a release
of [DouweBos/Argus](https://github.com/DouweBos/Argus). It is built by the
repository's `Release` GitHub Actions workflow from the tagged commit, and the
unsigned build goes straight from that workflow to SignPath. Nothing built on a
developer's machine is ever signed, and nothing from another project is signed
with this certificate.

Third-party components inside the installer (the Node.js runtime, ripgrep, the
JVM) are signed by their own publishers or ship unsigned as their upstream
does; they are not re-signed as Argus.

## Team roles

- **Committers and reviewers:** the [repository's
  collaborators](https://github.com/DouweBos/Argus/graphs/contributors) with
  write access. Changes from anyone else land through reviewed pull requests.
- **Approvers:** [Douwe Bos](https://github.com/DouweBos). Every production
  signing request is approved by hand in SignPath before it is signed.

Everyone with these roles uses multi-factor authentication on GitHub and
SignPath.

## Privacy

Argus does not transfer information to any networked system unless you ask it
to, or as described here:

- **Telemetry:** anonymous usage events, only with your consent and switchable
  to a presence-only heartbeat or off. Every event is listed in
  [Telemetry events](telemetry-events.md).
- **Updates:** the direct-download build checks
  `argus.houwert.dev/updates/` for a new version. The Store build updates
  through the Microsoft Store instead.
- **What you connect:** the agents you run (such as Claude Code), git remotes,
  GitHub, the Argus account service and paired phones talk to the services you
  set them up with.

## Reporting

Report a signed binary that misbehaves, or a security issue, through
[GitHub's private vulnerability reporting](https://github.com/DouweBos/Argus/security/advisories/new).
