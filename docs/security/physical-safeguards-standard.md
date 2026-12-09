# Physical safeguards standard (CC-346)

Status: Draft, version 1.0, Sprint 46 (Dec 8, 2026 PT). Owner: Security officer (Dummy). Not legal advice.

Where Circle Care's data may live and the laptops that may reach it (45 CFR 164.310, physical safeguards: facility
access, workstation use and security, device and media controls).

**Today:** the public demo (Replit and the Railway preview) holds **dummy data only**. Nothing on this page has been
bought or signed; no hosting vendor has been chosen for real health information.

## Requirements for any host that will hold real health information

| Requirement | What we need to see | Checked by |
|---|---|---|
| HIPAA-eligible service | The provider lists the exact services we'd use as HIPAA-eligible | Security officer (Dummy) |
| Business associate agreement | The provider offers a BAA for those services (signing is a separate, later decision) | Security officer (Dummy) |
| Data-centre access | Physical access limited to named staff, badge and logs, independent audit report (SOC 2 Type II or ISO 27001) | Security officer (Dummy) |
| Encryption at rest | Database, file storage and backups encrypted with keys the provider manages or we hold | Engineering lead (Dummy) |
| Encryption in transit | TLS 1.2 or newer everywhere, including to the database | Engineering lead (Dummy) |
| Backups | Encrypted backups in a second region, with a restore test every 3 months | Engineering lead (Dummy) |
| Media disposal | The provider wipes or destroys retired disks to NIST 800-88 | Security officer (Dummy) |
| US data residency | Health data stays in US regions | Security officer (Dummy) |

No vendor is chosen here and no prices are given; the vendor and BAA register
([CC-30](../compliance/30-vendor-baa-register.md)) records a choice when one is made.

## Laptop checklist

Every laptop that can reach a system holding real health information meets all of these:

- [ ] Full-disk encryption on (FileVault, BitLocker or LUKS).
- [ ] Screen locks after **5 minutes** idle, and a password or passkey to unlock.
- [ ] Operating system and browser updates installed within 14 days of release; automatic updates on.
- [ ] **No health information stored locally:** no exports, screenshots or database dumps on the laptop.
- [ ] Firewall on, and no remote-access tools except those the security officer approves.
- [ ] A lost or stolen laptop is reported the same day, so its sessions can be signed out and keys rotated.

## Workspaces

- Screens that show health information face away from windows and shared spaces.
- No health information on paper. If paper is unavoidable, it is shredded the same day.
