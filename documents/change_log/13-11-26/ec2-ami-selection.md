# EC2 AMI selection — 13-11-26

- Added an AMI selection section to the document-to-PO implementation/deployment HTML: official Canonical Ubuntu Server 26.04.1 LTS, amd64/x86_64, HVM, EBS gp3 for the proposed M7i instances.
- Updated it after reviewing the user's AWS console screenshot: choose the x86 option, not Arm, and verify Canonical publisher/owner and the AMI ID in the target region. Added the note that Free tier eligibility does not mean all instance/EBS usage is free.
- Included Canonical owner verification, region-specific read-only AMI discovery, recording/pinning the approved AMI ID, host startup security checks, optional Ubuntu Pro considerations and official Canonical/Docker sources.
- Confirmed official Docker documentation now lists Ubuntu 26.04 as supported and Ubuntu release notes identify 26.04.1 LTS with standard support through April 2031. No AMI ID was invented, no AWS resource was created and no running host configuration was changed.
