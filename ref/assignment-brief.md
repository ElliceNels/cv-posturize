---
title: Computer Vision (CV) final project brief
source: Brightspace -> CV module -> assignments
adaptation: reworded for conciseness
deadline: 2026-12-13T23:59:00Z
---

# CV final project brief

The final project spans weeks 6 and 7. The required deliverables (e.g., report, code) must be submitted by December 13th
at midnight (submission process below). Each team presents later on December 15th during a 20 minute time slot.

Form groups of 2–3 people. Choose one project track: (1) hardware, (2) web/mobile, or (3) research. Besides the report
(format & length TBD), each project track has its own deliverables ([Deliverables](#deliverables)). From Tuesday
December 1st, at the end of every session (morning/afternoon), I will chat with groups that have defined their topic to
align expectations, then I'll approve it and assign a time slot for their presentation.

Should you have any concerns or doubts about anything, please don't hesitate to let me know.

Kind regards, Juan.

## Deliverables

Each track is graded differently.

### Common deliverables

Each track must have a [Repository](#repository), [Report](#report), and a [Presentation](#presentation) (delivered by
the team).

### (1) Hardware track

- **Description:** deploy a CV system on an edge device for a real-world purpose. The device must have at least one
  camera. The system must take the device at least to 90% of its capacity, so very simple applications that underuse the
  device may not be accepted.
- **Demo:** live on a physical target device.
- **Diagrams:** hardware & peripheral topology; compilation & deployment pipeline.
- **Performance analysis:** latency (ms); FPS; peak VRAM/RAM; power consumption.
- **Ablation study + literature review:** not required.

### (2) Web/Mobile track

- **Description:** deploy a web/mobile application that receives user-generated data (e.g. web cam or documents/images
  to be uploaded) and perform a CV task on it. Don't implement cliché applications.
- **Demo:** live on instructor's laptop/phone.
- **Diagrams:** system architecture.
- **Performance analysis:** UX performance report.
- **Ablation study + literature review:** not required.

### (3) Research track

- **Description** either propose a novel model, test an existing model on an unseen domain, or benchmark a set of
  existing models for a specific task.
- **Demo:** not required.
- **Diagrams:** not required.
- **Performance analysis:** accuracy.
- **Ablation study + literature review:** required.

## Report

- Same IEEE format from the labs.
- Maximum length is 5 pages, excluding references and diagrams (hardware and web/mobile tracks).
- Add repository link (mandatory for all tracks) at the end of the abstract.
- For hardware and web/mobile, append diagrams as supplementary material. No length limit for these ones, but remember,
  I'll have ~30 hours to grasp all of your diagrams and reports, so be nice in terms of appendix length.
- Submit as a PDF to Brightspace by the deadline.

### Contents

- Focus on the technical part of the CV method used.
  - Don't include app usage instructions (they should be crystal clear during the demo), just a brief description on how
    it works and, at most, a screenshot if necessary.
- In the introduction, briefly describe the motivation of your chosen application.
- Do a quick research of similar commercial approaches out there and discuss them briefly (not full literature review).
- Include ~1 page of theoretical background about the CV model(s) used, how they work from the inside and mention other
  domains they are used.
- Describe your implementation and justify the decisions made along the way, if pertinent.
- Describe your testing methodology: setup and success/failure/edge cases.
- Include the performance analysis (details in track description above).

## Repository

- Do you best to make your code reproducible, but prioritize making it readable!
- The pipeline described in your report must be easily inferred from your code.
- Any means you think about to make your code understandable will be appreciated (`README.md`, docstrings, etc.)

## Presentation

- You'll be able to choose the 30-minute slot along the day (December 15th), in a first-approved-first-served system.
- Prepare slides with the methodology, a bit of background, implementation details and results.
- Your will have 20 minutes to present. You can distribute them as you want between the slides and the demo.

## Grading

| Component         | % Worth |
| ----------------- | ------- |
| Report            | 30      |
| Diagrams          | 10      |
| Presentation/demo | 40      |
| Code quality      | 20      |

## Bonus marks

Attending peers' presentations **and** joining the discussion earns extra marks. After each talk, the instructor asks
their own (graded) questions first, then opens the floor.
