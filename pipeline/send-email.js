// Sends one email through iCloud SMTP.
//   node send-email.js <message.json>                {"subject", "text", "html"?}
//   node send-email.js --subject "…" --text "…"      (failure alerts from a workflow)
// Needs ICLOUD_EMAIL and ICLOUD_APP_PASSWORD; NOTIFICATION_EMAIL is the recipient (default: the sender).
// Without credentials it prints the message and exits quietly, so local runs never send anything.
const fs = require('fs');
const nodemailer = require('nodemailer');

function readMessage(argv) {
    const flag = name => { const i = argv.indexOf(`--${name}`); return i === -1 ? undefined : argv[i + 1]; };
    if (flag('subject')) return { subject: flag('subject'), text: flag('text') || '' };
    if (!argv[0]) throw new Error('usage: send-email.js <message.json> | --subject … --text …');
    return JSON.parse(fs.readFileSync(argv[0], 'utf8'));
}

async function run() {
    const message = readMessage(process.argv.slice(2));
    const from = process.env.ICLOUD_EMAIL;
    const pass = process.env.ICLOUD_APP_PASSWORD;
    if (!from || !pass) {
        console.log(`No email credentials; not sending:\n${message.subject}\n\n${message.text}`);
        return;
    }
    const transporter = nodemailer.createTransport({ host: 'smtp.mail.me.com', port: 587, secure: false, auth: { user: from, pass } });
    const info = await transporter.sendMail({
        from: `"My Board Game Hobby" <${from}>`,
        to: process.env.NOTIFICATION_EMAIL || from,
        subject: message.subject,
        text: message.text,
        ...(message.html ? { html: message.html } : {}),
    });
    console.log(`Sent "${message.subject}" (${info.messageId})`);
}

// A failed send fails the step, so the workflow shows it and the digest isn't marked as sent.
run().catch(e => { console.error(`Could not send the email: ${e.message}`); process.exit(1); });
