# Go-live readiness

Owner: pm. Open items as of 8 December 2026. "Owner" means the project owner must act or decide.

## Content

| Item                                                                                                            | Who             |
| --------------------------------------------------------------------------------------------------------------- | --------------- |
| Real public email and WhatsApp in `siteConfig.contact`, then `isDemo: false` (the live site shows placeholders) | Owner, frontend |
| Real photos for Unit 603, the villa and the team (AI images are labelled "Illustrative image")                  | Owner           |
| Legal review of investor wording, projections, consent text and the draft privacy policy, in all languages      | Owner           |
| Terms page (none exists)                                                                                        | Owner, planning |
| Google Analytics id (`NEXT_PUBLIC_GA_ID`), which also turns on the cookie banner                                | Owner           |

## Operations

| Item                                                                                                         | Who     |
| ------------------------------------------------------------------------------------------------------------ | ------- |
| Send one real inquiry and confirm it is stored, shown in the panel and confirmed by email                    | Owner   |
| Deletion of inquiries 24 months after the last contact (promised in the privacy policy): nothing does it yet | backend |
| Decide whether old inquiries in the former Google Sheet are imported                                         | Owner   |
| Decide whether the GitHub repository stays public                                                            | Owner   |

## Not started

- Member features: a signed-in visitor sees only their name and email (D-011).
- Google sign-in.

## Before selling stay vouchers

| Item                                                                                     | Who           |
| ---------------------------------------------------------------------------------------- | ------------- |
| Stripe account for the licensed company; ask Stripe whether prepaid stays are accepted   | Owner         |
| Test purchase and refund with Stripe test keys, then set live keys (runbook, section 2a) | Owner, devops |
| Legal review: prepaid vouchers under the DET licence, refund terms, new privacy text     | Owner         |
| VAT: whether prices include it and what invoice buyers need                              | Owner         |
| A terms of sale page (only per-product terms exist)                                      | Owner         |
| Real public contact details, so buyers can reach the team                                | Owner         |
| Who checks the panel for date requests, and how often (no notification is sent)          | Owner         |
