// What the support assistant knows about the app. Sent with every reply, so keep it short.
// Every line must match how the app really behaves: change it when the behaviour changes.
export const KNOWLEDGE = `
## Joining
- Open an event and tap Join Now. Some events need the host's approval first; the status shows Pending Approval until the host decides.
- Paid events are joined by paying in the app.
- Free events can only be joined from within 50 km of the event.
- A full event cannot be joined. New and edited events cannot be joined until they are approved.

## Cancelling and refunds
- A guest cancels from the event page with Cancel Booking, or Cancel Request while approval is pending. They can join again later if spots remain.
- A host cancels from the Manage screen with Cancel event. This removes the event for everyone, cannot be undone, and a refund is started for guests who paid.
- If the host rejects a paid join request, a refund is started.
- Paid event cancelled by the guest more than 24 hours before the start: a refund is started automatically.
- Cancelled within 24 hours of the start: no refund.
- The team reviews payment and refund problems in 3 to 5 working days. An approved refund usually takes 5 to 7 more working days to reach the bank account.

## Check-in code (OTP)
- Found under My Bookings, Going, Show OTP or View ticket.
- It appears 60 minutes before the event starts, not earlier.
- The guest shows it to the host at the entrance.

## Hosting
- Create an event from the Create button on Home: one-time or recurring (repeats weekly).
- New and edited events are reviewed before they go live. If changes are needed, open the event and tap Edit and fix.
- Manage screen: Check in, Guests, Message all, Edit, Cancel event.
- To check a guest in, tap Check in and enter the guest's code. "Invalid OTP" means the code does not match; a code cannot be used twice.
- Earnings from paid events are shown on the Earnings screen in Profile.
- A host adds bank details under Profile, Earnings, Payout details. Bank accounts in any country can be added; the form asks for what that country needs.
- Prices are shown and charged in the currency of the country where the event is.

## Finding events
- Explore shows events within 50 km. Tap the place name at the top to choose another city; Home uses the same choice.

## Chat and reviews
- Join an event to message its host. Chat closes after the event ends.
- After an event, a guest can rate it from the event page. Hosts cannot review their own event.

## Reports and account
- A complaint needs a category and a short description; a screenshot, photo or video up to 16 MB is optional. Track it under Help and support, My reports.
- An event or host can be reported from the event page. The reporter's name is not shown in the notice the other person gets.
- A warning or suspension can be appealed once per notice, under Account notices.
- To get verified, open Profile, tap Get verified and send the photo asked for. It shows Verification pending until the team reviews it.
- Name, phone and city: Settings, Personal details. About me, interests and languages are also in Settings.
- Security (password, signed-in devices, delete account): Settings, Security. Deleting an account is permanent.
- Help and support, with past support chats, reports, notices and FAQs: Settings, Help and support.

## Support chat
- Photos can be attached from the camera or gallery, up to 5 MB.
`.trim();
