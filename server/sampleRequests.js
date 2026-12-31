/**
 * Anonymised sample client requests for demos and transparent verification.
 * Treated as sample data per BriefReady's responsible-design privacy commitment.
 */
export const SAMPLE_REQUESTS = [
  {
    id: 'clothing-store',
    title: 'Clothing Business Store',
    channel: 'WhatsApp',
    tag: 'Proposal example',
    description: 'Short, high-ambiguity e-commerce request from the Round 1 proposal.',
    text: 'Build a modern website quickly for my clothing business so customers can see products and buy them.',
  },
  {
    id: 'clinic-booking',
    title: 'Dental Clinic Booking',
    channel: 'Client email',
    tag: 'Multi-feature',
    description: 'Booking flow with vague reminders, payment gap, and optional blog.',
    text: `Hi there,

We run a dental clinic and want a clean, professional booking website where patients can view our services, schedule appointments, and get automated reminders before their visit. Patients should also be able to pay online.

Maybe add a blog later if possible. Needs to be mobile friendly and easy to use. Please send a quote ASAP!

Thanks,
Clinic Team`,
  },
  {
    id: 'saas-dashboard',
    title: 'SaaS Ops Dashboard & App',
    channel: 'Slack DM',
    tag: 'Tension alert',
    description: 'Broad feature wishlist paired with tight timeline and vague budget.',
    text: 'Hey! Need a full analytics dashboard and mobile app with user login, role-based access, Stripe billing, live chat, and inventory tracking for our warehouse staff. Looking to launch within 1 week on a tight budget. We already have a logo and some product spreadsheets.',
  },
  {
    id: 'portfolio-well-defined',
    title: 'Architecture Portfolio',
    channel: 'Email brief',
    tag: 'Clearer scope',
    description: 'Shows how BriefReady suppresses already-confirmed and excluded items.',
    text: 'Need a 4-page portfolio website for my architecture studio with a contact form and SEO setup. No payment needed, no login, and no backend. I will provide all photos, case study copy, and brand assets. Budget is $1,800 and target deadline is May 15, 2026.',
  },
  {
    id: 'static-contradiction',
    title: 'Static Site Contradiction',
    channel: 'Chat excerpt',
    tag: 'Edge case',
    description: 'Demonstrates cross-clause tension detection between "no backend" and login/payments.',
    text: 'Build a simple static website with no backend, but customers need to log in and pay online ASAP. Something modern like Airbnb, etc.',
  },
];
