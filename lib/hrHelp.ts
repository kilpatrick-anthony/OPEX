import type { HrActor } from '@/lib/hrAccess';
import { hrDestinations, type HrDestinationKey } from '@/lib/hrDestinations';

export type HrHelpTopic = { title: string; steps: string[] };

export const hrHelp: Record<Exclude<HrDestinationKey, 'dashboard' | 'help'>, HrHelpTopic[]> = {
  recruitment: [
    { title: 'Create and advertise a vacancy', steps: [
      'Save a job description, then select Use for new vacancy to make an independent copy.',
      'Enter the employer and location. Leave the external link blank for the built-in CV form, or supply an external application link.',
      'Save a draft or publish to the public board. Open Applicants beside a vacancy to enter referrals and applications from other sites.',
      'Select an applicant to record an interview date, notes and offer terms. Save Accepted before a super admin confirms the store and start date to create a profile.',
      'Use the careers embed code for the website. Copy the advert to Indeed separately and close it there when hiring ends.',
    ] },
  ],
  reports: [
    { title: 'Compare stores and download figures', steps: [
      'Choose a completed week and location, then select Apply. Directors see the full network and leads see their managed stores.',
      'Staff and attendance follow the current home store. Shifts and completed tasks follow the work location. Headcount, compliance and open tasks always reflect today.',
      'Use CSV for a spreadsheet or JSON for a data import. Blank values indicate missing or inapplicable figures.',
    ] },
  ],
  tasks: [
    { title: 'Run a store checklist', steps: [
      'Open Store tasks from the dashboard or inbox. Check each step and attach a photo when required. One person completes a shared checklist for the store.',
      'Leads can select a store and schedule a task once, daily or weekly. Enter one step per line, up to 240 characters each.',
      'Overdue dates stay open until completed or stopped. Stopping a schedule closes all outstanding dates and keeps previous completions.',
    ] },
  ],
  academy: [
    { title: 'Complete training and renew certificates', steps: [
      'Open My courses, read the lesson and answer every quiz question correctly. Retry if needed.',
      'Download the internal PDF under Certificates. Return to the course when your renewal appears in the inbox 30 days before expiry.',
    ] },
  ],
  announcements: [
    { title: 'Read or publish a notice', steps: [
      'Open an announcement from Inbox. Tick the confirmation box on required notices and choose Confirm reading.',
      'Store leads can publish to their home-store teams. Directors and super admins can also select all staff. Leave the time blank to publish now or enter a future Dublin time.',
      'Manage announcements shows recipients and response times. To correct a notice, withdraw it and publish a new one.',
    ] },
  ],
  inbox: [
    { title: 'Review updates and ask payroll', steps: [
      'Open a payroll update to view the record. Mark it as read to clear it from your inbox.',
      'Choose a date in the relevant week and a topic to ask payroll. Reply in the same conversation to reopen a resolved query.',
      'Managers can open pending reviews for their stores. Directors and super admins also handle payroll approvals and private queries.',
    ] },
  ],
  payslips: [
    { title: 'Download your payslip', steps: ['Choose a week to download the PDF uploaded by payroll. Contact payroll if a week is missing or needs correction.'] },
  ],
  payroll: [
    { title: 'Prepare weekly payroll', steps: [
      'Select one employer’s stores and the payroll week. Review pending shifts and rates in Roster. Sick pay follows home store. Check employer, certification and service in Attendance.',
      'Confirm the public holiday benefit and eligibility for each date. Enter verified pay excluding overtime. Approval posts annual leave to the holiday ledger. Check for previous manual deductions before submitting.',
      'Match approved reimbursements to the correct employee. Remove incorrect entries before replacing them. Confirm your review before downloading the gross payroll report.',
      'Open Approvals & pay history. A second director or super admin approves the week. Return a pending run or reverse an approved run with a reason before correcting it.',
      'After approval, check the recipient and publish one individual PDF per employee. Withdraw a PDF before replacing it.',
    ] },
  ],
  roster: [
    { title: 'Find shifts and record time', steps: [
      'Open My shifts with your personal login. Choose Clock in when you start and Clock out when you finish. Report missed punches to your store lead.',
      'Use Weekly planner to drag or tap a draft and confirm a move. Copy the previous week or save and reuse named templates. Review each new rate before publication.',
      'Submit holiday dates under Holiday requests. Home-store managers review pending requests and resolve conflicting shifts before approval. Approved dates block scheduling at all stores.',
      'Enable alerts on your personal device for published shifts, cancellations and approved swaps. If your store requires a location check, allow precise location when clocking in.',
      'Choose a store to set minimum staffing by weekday and time. Directors can set the clock-in radius and record confirmed holiday usage. Company settings controls the early clock-in window, alerts and dated accrual rates.',
      'On shift now checks clock records every 30 seconds. Weekly punctuality uses approved clock-in times. Directors can set weekly gross budgets and check overspend warnings.',
      'Store leads and directors can choose a store, add draft shifts and publish them. An earlier finish time means the following day.',
      'Hours review compares weekly plans and approved hours across assigned stores. Directors can set employee overtime thresholds and the date adult rules begin. Verify warnings before publishing or processing payroll.',
      'In store view, create a pairing code. Enter it at /clock on a separate signed-out tablet. One tablet per store stays paired for 12 hours. Staff generate their own private PIN under My shifts. Rotate a lost PIN there or disconnect the device from store view.',
      'Choose Open shift in the employee list to invite requests immediately. Staff can request or withdraw in My shifts. A separate manager approves one request to publish the shift, declines individual requests or closes the offer. Only assigned shifts count toward staffing.',
      'Mark whole days unavailable before scheduling. Add an end date to repeat weekly. To exchange published shifts at one store, share the private swap code under Request swap, request a swap, then have the other employee accept. A separate manager approves both shifts. Cancel an unresolved swap before clocking in.',
      'Start and end each break. Request corrections after work with actual local times, unpaid minutes and a reason. A different manager reviews corrections and confirms unpaid minutes for ordinary shifts.',
      'Directors can enter the verified rate on each shift and download approved hours by store. Blank rate and cost fields need review. The calculation uses elapsed time rounded to the nearest minute less confirmed unpaid minutes.',
      'To replace a shift before clock-in, cancel it and publish the replacement. Tell the employee about any change.',
    ] },
  ],
  week: [
    { title: 'Find my tasks, training and notices', steps: [
      'Open My Week and check Your next steps for shift tasks, HR items and open surveys.',
      'For a first-five-shifts task, open Lesson and knowledge check. Answer the question, practise with your trainer, then choose Ready for sign-off.',
      'Read Store notices and choose Acknowledge when a notice asks you to confirm you have read it.',
    ] },
  ],
  people: [
    { title: 'Find an employee and check what needs attention', steps: [
      'Open People Overview or My Team and choose a name in Employees. If you have company-wide access, use Compliance by location to narrow the list.',
      'Open the profile for requirements, training, reviews, action plans and files available to your role. For work permission and training, the due date may represent expiry or renewal.',
      'Use Needs attention for upcoming or overdue records. Monday Compliance also shows missing checklist items and lets you assign follow-ups.',
    ] },
    { title: 'Record a review, training item, action plan or file', steps: [
      'Open the employee profile and expand Add training, review, action or file. Choose the record type and complete the relevant dates and notes.',
      'For probation or performance reviews, record the score and leave the review in Draft until it is ready to publish. Check Share record with employee when you want the employee to see it.',
      'For action plans, use Employee owns the action where appropriate. Where your role can upload a PDF, use the separate sharing checkbox if the employee should also see the attachment.',
    ] },
  ],
  profile: [
    { title: 'View and update my profile', steps: [
      'Open HR Dashboard for your personal holiday balance, attendance, service, shared training and documents awaiting signature. Holiday balances show the payroll cutoff, and incomplete or older figures are identified.',
      'Open My Profile for your personal information, training, reviews, files and goals.',
      'Use Personal details to update your contact information. Use Profile photo to upload or replace your picture.',
      'Use Acknowledge review or Mark ready for verification when those options appear on a record.',
    ] },
  ],
  skills: [
    { title: 'Check the skills matrix', steps: [
      'Open Skills & Onboarding and use the Location filter to find the people and sign-offs visible to you.',
      'Shared skills carry across locations. Site-specific skills require a separate sign-off at each location. Previous versions remain visible when a skill changes.',
    ] },
  ],
  documents: [{ title: 'Prepare and electronically sign staff paperwork', steps: [
    'Directors can save a Google Docs master in the template library, select a staff member and prepare an individual draft. Open the copy in Google Docs to edit it.',
    'Export a PDF from the working document or upload the edited PDF, then download and review the exact snapshot before issuing. Optionally sign for the employer.',
    'Employees open Documents & Signatures, download and review the document, enter their full name and portal password, and confirm electronic consent. The completed PDF includes an audit page and is filed in the employee profile.',
  ] }],
  handbook: [
    { title: 'Search the Knowledge Hub', steps: [
      'Open Knowledge Hub. Search by topic or location and filter by policy, procedure, training, FAQ or portal help. Expand a result to read it.',
      'Check the location and revision shown with the guide before following it.',
    ] },
  ],
  compliance: [
    { title: 'Run the Monday compliance check', steps: [
      'Open Monday Compliance and choose a home location to review missing requirements, incomplete records, overdue items and renewals due within 30 days.',
      'Open Set follow-up on an item, choose an owner and set a follow-up due date. Use the employee link to update evidence or the original record.',
      'The dashboard reads HR records. Items held only in the separate Monday tracker need to be recorded in HR to appear here.',
    ] },
  ],
  attendance: [
    { title: 'Track punctuality and statutory sick leave', steps: [
      'Open Attendance & Sick Leave using director or super admin access. Select a reporting date and optionally an employee.',
      'Record the approved scheduled start and actual clock-in, or record a sick day with the correct legal employer, ordinary hours and certification status. Use Pending review until evidence is confirmed.',
      'Review weekly, monthly and annual totals. Use Correct entry or Exclude for errors. Record the actual absence date so a new calendar year starts a separate balance.',
      'Check the annual paid-day entitlement and approved payroll before classifying a day as paid. Do not enter medical diagnoses in the source field.',
      'After reconciling the previous payroll week, open Weekly workforce figures from Attendance & Sick Leave or the HR Dashboard. Enter approved scheduled hours and accrued / remaining holiday balances from the tracker. The dashboard shows an absence rate when roster coverage is complete and reports holiday coverage separately.',
    ] },
  ],
  leavers: [
    { title: 'Prepare and close a leaver checklist', steps: [
      'Open Leaver Checklists, select the employee, enter their last working day and start the checklist.',
      'Mark the handover and payroll steps done once completed. A Director or Super Admin confirms the access and records steps.',
      'A Super Admin can finish the checklist on or after the last working day and deactivate the linked employee login while archiving the profile. Review any privileged or shared account separately.',
    ] },
  ],
  surveys: [
    { title: 'Take an anonymous workplace survey', steps: [
      'Open Workplace Surveys using your personal staff sign-in. Select Take survey while the survey is open.',
      'Answer the rating questions and add any optional comments you want to share. Leave out names and identifying details.',
      'Submit once. Leadership receives grouped results after the survey closes if at least five people respond.',
    ] },
  ],
  pulse: [{ title: 'Answer the weekly pulse and review morale trends', steps: [
    'Open HR Dashboard, My Week or Team Pulse. Tap one of the five ratings to answer the weekly question once. Participation is optional.',
    'Store Leads see closed-week results for their assigned stores and Directors see company-wide and store results. Groups with fewer than five responses are hidden. Scores are stored as aggregates.',
    'Directors can enable or pause future weekly questions and edit the question list under Weekly scheduling. Use the same question to compare changes directly.',
  ] }],
  feedback: [
    { title: 'Send anonymous feedback to the directors', steps: [
      'Open Anonymous Feedback and write your message in Your feedback.',
      'Leave out names, shift details or other information that could identify you if you want to stay anonymous.',
      'Choose Send anonymous feedback. Directors can review messages in their private inbox.',
    ] },
  ],
  ideas: [
    { title: 'Suggest an improvement', steps: [
      'Open the staff ideas form and give your suggestion a short title.',
      'Describe what you would change and how it would help. Add an email address if you want someone to follow up, then submit.',
    ] },
  ],
  updates: [
    { title: 'See what happened after a survey', steps: [
      'Open You Said, We Did and find the survey by title.',
      'Read You said, We’re doing and We did for the staff-facing summary and progress.',
    ] },
  ],
  surveyManagement: [
    { title: 'Create and publish a workplace survey', steps: [
      'Open Manage Surveys & Reports and choose Create a culture survey. Set the title, opening date and last day.',
      'Edit the starter questions or choose questions from the bank. Ratings use one Topic | Question per line. Comments use one prompt per line.',
      'Save the draft, reopen it to check dates and wording, then choose Publish survey. Publication locks the questions.',
    ] },
    { title: 'Review results and share what changed', steps: [
      'Open the survey report once the survey has closed. The report becomes available when at least five people have responded.',
      'Save Findings and add follow-up actions with owners, due dates and progress. Use the print control for a shareable aggregate report.',
      'Draft a separate You Said, We Did update for staff. Remove any identifying information or verbatim comments before publishing it.',
    ] },
  ],
  questionBank: [
    { title: 'Build and reuse a bank of survey questions', steps: [
      'Open Culture Survey Question Bank to add or edit rating statements and comment prompts. Archive items you want to take out of circulation and restore them from Archived questions.',
      'Use Generate questions with AI to choose topics, a format, a batch size and a language. Enter general topics only. Review and edit the suggestions, then save the ones you want to keep.',
      'In a survey draft, open Choose from the question bank, tick your questions and add them to the draft. Review the copied wording before saving.',
    ] },
  ],
  feedbackInbox: [
    { title: 'Review anonymous feedback', steps: [
      'Open Feedback Inbox and review the submissions available to directors.',
      'Use the inbox controls to record your review. Use survey action plans for follow-up that belongs to a workplace survey.',
    ] },
  ],
  ideasInbox: [
    { title: 'Review and track staff ideas', steps: [
      'Open Ideas Inbox to review suggestions.',
      'Use Change status and choose Update. Filter by status to find ideas at a particular stage.',
    ] },
  ],
  access: [
    { title: 'Add staff individually or in bulk', steps: [
      'Open People & Access and choose Add employee for one person. Set their home location and any secondary locations.',
      'For several people, choose Bulk add staff, download the template and save it from Excel as CSV UTF-8. Preview the import and correct flagged rows before submitting.',
      'Open the saved profile to set up or link a personal login separately.',
    ] },
    { title: 'Review HR access and Store Lead assignments', steps: [
      'In People & Access, open the employee to review their personal login and HR access. Use Review HR grants to check existing grants across accounts.',
      'To assign Store Lead scope, choose the store under Store Lead access and confirm the assignment.',
      'Use the employee’s home location for their primary reporting and access. Use secondary locations to record stores they also work in.',
    ] },
  ],
  platforms: [
    { title: 'Return to the platform chooser', steps: [
      'Choose All Platforms from the HR dashboard or More menu. Select the platform you want to open.',
      'Use the workspace switcher in the header to move between platforms available to your account.',
    ] },
  ],
};

export const manageOnboardingHelp: HrHelpTopic = {
  title: 'Assign an onboarding pack or sign off a skill',
  steps: [
    'In Skills & Onboarding, choose an employee you manage. Select the Team Member or Lead pack and the location, then choose Assign onboarding pack.',
    'The employee works through the lessons and knowledge checks in My Week. Confirm the practical task and choose Sign off when they have demonstrated the skill.',
    'Use Record a skill sign-off for an individual skill, or link coaching to a standards finding if the relevant action is available to you.',
  ],
};

export const editorHelp: Partial<Record<HrDestinationKey, HrHelpTopic>> = {
  academy: { title: 'Set up training', steps: [
    'Choose Create a course under Assign training. Select a lesson, renewal interval and up to five questions with three options each.',
    'Expand a course, choose a due date and staff, then check Team progress. Archive superseded courses to stop their reminders.',
  ] },
  week: {
    title: 'Publish a store notice and check read receipts',
    steps: [
      'Open My Week and expand Publish a notice under Store notices. Choose the location and audience.',
      'Tick Require acknowledgement if staff should confirm they have read the notice. Enter the title and message, then publish.',
      'Open Read receipts on the published notice to see who has acknowledged it. Archive the notice when it is no longer needed.',
    ],
  },
  handbook: {
    title: 'Publish or revise a handbook guide',
    steps: [
      'Open Knowledge Hub and choose Add resource. Select a type and audience, enter the content and optionally link a document or video.',
      'Choose Publish resource. To make changes, expand a resource and choose Edit to publish a new revision.',
      'Use Archive to remove outdated content from staff search results.',
    ],
  },
};

export function accessibleHelp(role: string, actor: HrActor | null, ideas?: string) {
  const canEditStaffTools = role === 'director' || role === 'super_admin';
  return hrDestinations(role, actor, ideas).flatMap((destination) => {
    if (destination.key === 'dashboard' || destination.key === 'help') return [];
    const topics = [...hrHelp[destination.key]];
    if (destination.key === 'skills' && (actor?.isDirector || actor?.stores.length)) topics.push(manageOnboardingHelp);
    const editorTopic = editorHelp[destination.key];
    if (canEditStaffTools && editorTopic) topics.push(editorTopic);
    return topics.map(topic => ({ ...topic, destination }));
  });
}

