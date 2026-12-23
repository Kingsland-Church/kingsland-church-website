/* What people can choose on the contact form. Used by the page (contact.js)
   and by the sender (worker/contact.js). Links such as /contact/?about=room
   open the form with that topic chosen. */
export const TOPICS = [
  { id: 'visit', name: 'Visiting', hint: 'Tell us when you hope to come and who\'s coming with you, so we can look out for you.' },
  { id: 'alpha', name: 'Alpha', hint: 'Ask us anything, or let us know you\'d like to join the next course.' },
  { id: 'prayer', name: 'Prayer', hint: 'Share as much or as little as you like. Leave a phone number if you\'d like a call.' },
  { id: 'support', name: 'Help and support', hint: 'Share as much or as little as you like. Leave a phone number if you\'d like a call.' },
  { id: 'life', name: 'Wedding, funeral or baptism', hint: 'Tell us a little about what you\'re planning, and any dates you have in mind.' },
  { id: 'group', name: 'Joining a group', hint: 'Which group interests you, or what sort of thing are you looking for?' },
  { id: 'room', name: 'Hiring a room', hint: 'Tell us the date and times, how many people, and what it\'s for.' },
  { id: 'other', name: 'Something else', hint: 'How can we help?' }
];
