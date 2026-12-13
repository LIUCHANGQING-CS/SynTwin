export const guides = {
  'booking-options': {
    title: 'Booking options',
    summary: 'Choose a whole classroom for a group session or a single seat for individual study. The booking type determines which spaces and times the workspace can offer.',
    sections: [
      { title: 'Whole classroom', entries: [
        ['When to choose it', 'Use a whole-room request for a project meeting, group discussion or presentation rehearsal where the group needs to use the space together.'],
        ['What to compare', 'Check the room name, building, capacity and available time slots. If a slot is unavailable, compare another classroom or choose another date before submitting.'],
        ['What your request covers', 'A whole-classroom request covers the room for the selected session. You do not need to choose or request seats individually.'],
      ] },
      { title: 'Individual seat', entries: [
        ['When to choose it', 'Choose a seat for independent study when a classroom is open for shared use. Other students may use the same classroom during that session.'],
        ['How to read the layout', 'Seat numbers identify positions on the diagram. An unavailable seat is marked and cannot be selected. The teaching area helps you orient yourself before choosing a position.'],
        ['What your request covers', 'Your request is for one seat in one classroom at the selected time. If the seat you prefer is unavailable, try another seat or a different classroom.'],
      ] },
    ],
    example: ['Which option fits?', 'For a group preparing a presentation, start with Whole classroom and compare the capacity of the available rooms. For a student working alone between classes, choose Individual seat and look for an open shared session.'],
  },
  'how-it-works': {
    title: 'How SynTwin works',
    summary: 'Follow a booking request from the first availability check through to its outcome. The student workspace brings the timetable, classroom view and request history together.',
    sections: [
      { title: 'Find an available space', entries: [
        ['Set the booking type and date', 'Sign in, open Classroom booking and choose Whole classroom or Individual seat. Select the date you plan to use the space. Times in the workspace are shown in Malaysia time (MYT).'],
        ['Compare classroom options', 'Use the classroom list to check each room’s building, capacity and number of available slots for the selected date and booking type. Switch rooms if the first one does not suit your plans.'],
        ['Choose a time and, if needed, a seat', 'Select a time marked Available. For a shared session, use the classroom diagram to pick a free seat. If an option is unavailable, choose a different seat, classroom or date.'],
      ] },
      { title: 'Submit and follow up', entries: [
        ['Check the selection', 'Before submitting, confirm the classroom, date and time. For a shared booking, also confirm the seat number. If you change the room or date, check the available times again.'],
        ['Submit the request', 'Select Submit booking request. A successful submission creates a Pending entry in My requests. If the selection has become unavailable, choose another option and try again.'],
        ['Read the review outcome', 'Pending means a request is awaiting review. Approved means it was accepted in the demo. Declined means it was not accepted and you can submit a new request for another option.'],
      ] },
    ],
    example: ['Example: booking a group study session', 'Choose Whole classroom, select your study date and compare the rooms. If your preferred slot is unavailable, try another room. Select an available time, submit the request and open My requests to see its Pending status.'],
  },
  help: {
    title: 'SynTwin Help',
    summary: 'Find answers about signing in, reading availability and checking your booking requests. For project enquiries, see About us.',
    sections: [
      { title: 'Account and verification', entries: [
        ['I haven’t received the registration code', 'Check the email address and your spam folder. If the code has not arrived, wait at least one minute before requesting another. Codes expire after ten minutes.'],
        ['The sign-in button is unavailable', 'Wait for Cloudflare security verification to complete. If the verification fails to load, refresh the page and try again.'],
        ['Can I use my Google account?', 'If Google sign-in is available, complete the security check and choose Sign in with Google. SynTwin creates your account the first time you sign in this way.'],
      ] },
      { title: 'Bookings and requests', entries: [
        ['Why can’t I select a time or seat?', 'An unavailable slot or seat cannot be requested. Confirm the selected date and booking type, then try a different classroom, time or seat.'],
        ['Where is my booking request?', 'Sign in with the same account and open My requests in the student workspace. Requests are stored with your account and appear on other devices signed in to the same account.'],
        ['Does an approval reserve a room at UTM?', 'No. SynTwin is a course prototype. Its schedules, room availability and approval outcomes are examples for demonstrating the workflow.'],
      ] },
    ],
    example: ['Need to report a problem?', 'Describe the page, booking type and step where the issue occurred. Include the error text if you saw one. Leave out passwords, email verification codes and other account credentials.'],
  },
  about: {
    title: 'About SynTwin',
    summary: 'Smart Classroom Digital Twin is a SCSM2113 course project focused on making classroom availability and booking requests easier to understand.',
    sections: [
      { title: 'The project', entries: [
        ['Why we built SynTwin', 'Students planning group work or independent study need to know which rooms are available, when they can use them, and whether their request has been accepted. SynTwin brings those checks into one workspace.'],
        ['Campus context', 'The project draws on the UTM Faculty of Computing setting, including Bilik Kuliah 3 in Building N28. The prototype uses sample schedules and layouts to demonstrate how a classroom digital twin can support booking decisions.'],
        ['What the demo covers', 'Students can compare classrooms and time slots, request a whole room or a seat in a shared session, and check their request status. The demo does not reserve UTM facilities.'],
      ] },
      { title: 'Design and implementation', entries: [
        ['Availability at a glance', 'The workspace pairs the room and seat layout with written availability labels. Students can see which choices are open before they submit.'],
        ['Clear request status', 'A submitted request starts as Pending. The prototype shows Approved or Declined as separate outcomes so students know whether to look for another option.'],
        ['Technology', 'The web interface uses Vue, Tailwind CSS and TypeScript. FastAPI provides the account endpoints, with SQLite storing accounts and sessions.'],
      ] },
    ],
    example: ['Questions and feedback', 'Felix Liew is the project author and contact for SynTwin. Use the details below for questions about the prototype or to share feedback on the booking experience.'],
  },
}
