// Static content: icons, rules & regulations, FAQ
const s = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;

export const I = {
  arrow: s('<path d="M7 17L17 7M8 7h9v9"/>', 'class="arrow"'),
  pin: s('<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  cal: s('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  clock: s('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  seat: s('<path d="M7 4h6a2 2 0 0 1 2 2v7H7z"/><path d="M5 13h12a2 2 0 0 1 2 2v2H5zM7 17v3M17 17v3"/>'),
  gear: s('<circle cx="6" cy="6" r="2"/><circle cx="12" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="12" cy="18" r="2"/><path d="M6 8v8M12 8v8M18 8v4H6"/>'),
  fuel: s('<path d="M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16M3 21h13M4 10h11"/><path d="M15 8l3 3v6a1.5 1.5 0 0 0 3 0V9l-3-3"/>'),
  wheel: s('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/><path d="M12 3v7M4.5 16.5l6-3M19.5 16.5l-6-3"/>'),
  shield: s('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>'),
  check: s('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  user: s('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'),
  cash: s('<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9v.01M18 15v.01"/>'),
  phone: s('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>'),
  mail: s('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>'),
  info: s('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/>'),
  search: s('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>'),
  locate: s('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="7"/>'),
  card: s('<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="11" r="2"/><path d="M5.5 16c.7-1.5 1.8-2 3-2s2.3.5 3 2M14 10h4M14 13h3"/>'),
  passport: s('<rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="12" cy="10" r="3"/><path d="M9 17h6"/>'),
  globe: s('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
  car: s('<path d="M5 17h14v-4l-2-5H7l-2 5z"/><circle cx="8" cy="17" r="2"/><circle cx="16" cy="17" r="2"/><path d="M5 13h14"/>'),
  send: s('<path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/>'),
  key: s('<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M15 8l2 2"/>'),
  drag: s('<path d="M8 12h8M12 8v8M4 12l2-2v4zM20 12l-2-2v4zM12 4l-2 2h4zM12 20l-2-2h4z"/>'),
  sparkle: s('<path d="M12 3l2 5.5L19.5 10.5 14 12.5 12 18l-2-5.5L4.5 10.5 10 8.5z"/>'),
  chat: s('<path d="M4 5h16v11H9l-5 4z"/>'),
  moon: '<svg class="moon" viewBox="0 0 24 24" fill="currentColor"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/></svg>',
  sun: '<svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="12" r="4" fill="currentColor"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/></svg>'
};

export const RULES_HTML = `
<h4>1. Eligibility &amp; identity</h4>
<ol>
  <li>You must be at least 18 years old. To drive a car yourself (self-drive) you must be 21 or older and hold a valid Pakistani or international driving licence.</li>
  <li>You register with one valid identity document: <b>CNIC</b>, <b>Passport</b> or <b>National ID card</b>, together with a mobile number you can be reached on.</li>
  <li>All information you give must be true. Fake or borrowed identities lead to permanent removal and may be reported to the authorities.</li>
  <li>At pickup, the renter must show the original ID document used on Aero (and driving licence for self-drive) to the owner.</li>
</ol>
<h4>2. Rules for renters</h4>
<ol start="5">
  <li>Use the car only for lawful purposes. No racing, towing, sub-renting, carrying goods for hire, or smoking inside the car.</li>
  <li>Return the car on time, in the same condition and with the same fuel level. Late returns are charged by the hour; more than 3 hours late counts as an extra day.</li>
  <li>Do not drive outside the agreed city or region (for example, to the northern areas) without the owner's written permission.</li>
  <li>You are responsible for traffic challans, tolls, parking fines and any damage caused by misuse or negligence during your rental.</li>
  <li>In an accident, stay safe, call <b>1122</b> or <b>15</b> if needed, and inform the owner immediately.</li>
</ol>
<h4>3. Rules for owners</h4>
<ol start="10">
  <li>Only list a car you own or are legally allowed to rent out. It must be roadworthy, registered, with valid token tax and insurance, and its registration book must be in the car.</li>
  <li>The price you list is the price you charge. You may accept a lower offer, but you may not add hidden charges after confirming.</li>
  <li>Reply to booking requests within 24 hours. Cancel a confirmed booking only in a genuine emergency.</li>
  <li>Drivers you provide must hold a valid licence and behave professionally and respectfully.</li>
</ol>
<h4>4. Payments</h4>
<ol start="14">
  <li>The default payment method is <b>cash</b>, paid to the owner at pickup.</li>
  <li>Renter and owner may instead use <b>Easypaisa</b> or <b>bank transfer</b> by their own mutual arrangement. Aero does not collect, hold or refund money and is not responsible for payments made between users.</li>
  <li>Any security deposit must be agreed before pickup and returned when the car comes back in the agreed condition.</li>
</ol>
<h4>5. Bookings &amp; cancellations</h4>
<ol start="17">
  <li>Every booking needs the owner's approval. A request is only a booking after the owner accepts it.</li>
  <li>Renters can cancel a pending request at any time, and a confirmed booking any time before pickup.</li>
  <li>A car can never be confirmed twice for overlapping times. Requests that clash with a confirmed trip are declined automatically.</li>
</ol>
<h4>6. Privacy &amp; conduct</h4>
<ol start="20">
  <li>Your ID number is never shown publicly. Phone numbers are shared only between renter and owner after a booking is confirmed.</li>
  <li>Be respectful. Harassment, discrimination or fraud leads to account suspension.</li>
  <li>Aero is a platform that connects renters and owners. The rental agreement is between the renter and the owner. Aero may suspend accounts that break these rules.</li>
</ol>`;

export const FAQ = [
  ['Do I need an account to look at cars?', 'No. Anyone can browse and search every car on Aero. You only need an account when you want to apply for a car or list your own.'],
  ['How do I rent a car?', 'Search by city or your location and choose your pickup and return date and time. Open a car, check the price, choose with or without a driver, and press "Apply for this car". The owner gets your request and accepts or declines it. Once accepted, you both see each other\'s phone number to arrange pickup.'],
  ['What do I need to register?', 'Your name, email, a password, a valid Pakistani mobile number and one identity document: CNIC, Passport or National ID card. At the end you must read and accept the Aero rules and regulations.'],
  ['Can foreigners or overseas Pakistanis use Aero?', 'Yes. Register with your passport or your National ID card and a Pakistani mobile number you can be reached on during your trip.'],
  ['How is the price calculated?', 'Owners set their own daily price (and an hourly price for same-day trips). For trips longer than one day you pay the daily price for every 24 hours. For a trip within a single day you pay per hour, and never more than the daily price.'],
  ['Can I rent a car for just a few hours?', 'Yes. Turn on "Same day (hourly)", pick the date and choose a time range, for example 10:00 AM to 4:00 PM. Hourly booking is available on cars whose owner offers an hourly rate.'],
  ['Can I get a car with a driver?', 'Yes. Many owners offer a driver for a fixed charge per day, shown on the car page. Some luxury cars are offered with a driver only. Use the "With driver" filter to see them.'],
  ['Can I negotiate the price?', 'The owner\'s listed price is shown on every car. When you apply you can optionally make an offer (at least 50% of the listed price). The owner decides whether to accept it.'],
  ['How do I pay?', 'Payment is in cash to the owner at pickup. If you and the owner both agree, you can use Easypaisa or a bank transfer instead. Aero does not handle any money.'],
  ['The car I want is not available. What now?', 'Aero suggests similar cars with a similar price, the same body type or the same brand, so you can pick another one that is free for your dates.'],
  ['How do I cancel?', 'Open Dashboard → My trips and press Cancel. Pending requests can be cancelled any time; confirmed bookings can be cancelled before pickup.'],
  ['How do I list my car and earn?', 'Create an account, go to Dashboard → List a car, enter the details and your price, and publish. You can hide, edit or delete the car at any time, and you decide who rents it.'],
  ['Is my personal data safe?', 'Passwords are stored as salted SHA-256 hashes, never as plain text. Your ID number is masked and never shown publicly, and your phone number is only shared after you confirm a booking.']
];

export const CITY_COORDS = {
  Islamabad: [33.6844, 73.0479], Rawalpindi: [33.5651, 73.0169], Lahore: [31.5204, 74.3587],
  Karachi: [24.8607, 67.0011], Peshawar: [34.0151, 71.5249], Faisalabad: [31.4504, 73.135],
  Multan: [30.1575, 71.5249], Quetta: [30.1798, 66.975]
};

export const PAINTS = [
  ['#16181d', 'Black'], ['#f2f2ef', 'White'], ['#b9bec6', 'Silver'], ['#6b7280', 'Grey'],
  ['#1f3b73', 'Blue'], ['#b3121f', 'Red'], ['#2b3340', 'Gunmetal'], ['#7a5a3a', 'Bronze']
];
