import fs from 'fs';
import http from 'http';
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  Browsers,
  fetchLatestWaWebVersion,
  downloadMediaMessage
} from '@whiskeysockets/baileys';
import pino from 'pino';
const statusStore = new Map();
async function startBot(number, onCode) {
  let pairingAsked = false;
  const { state, saveCreds } = await useMultiFileAuthState(`sessions/${number}`);
const { version } = await fetchLatestWaWebVersion();
console.log('WA Version:', version.join('.'));
  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: Browsers.ubuntu('Chrome')
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr && !sock.authState.creds.registered && !pairingAsked) {
      pairingAsked = true;
      try {
        await new Promise((r) => setTimeout(r, 3000));
        const code = await sock.requestPairingCode(number);
        console.log('\nPAIR CODE:', code.match(/.{1,4}/g).join('-'));
        if (onCode) onCode(code.match(/.{1,4}/g).join('-'));
        console.log('WhatsApp > Linked devices > Link a device > Link with phone number instead\n');
      } catch (e) {
        console.log('Pair code error:', e.message);
      }
    }

    if (connection === 'open') {
      console.log('VIHAZ MD Bot connected!');
    }

    if (connection === 'close') {
      const status = lastDisconnect?.error?.output?.statusCode;
      console.log('Connection closed:', status);
      if (status !== DisconnectReason.loggedOut) {
    setTimeout(() => startBot(number), 3000);
      } else {
        console.log('Logged out. auth_info folder eka delete karala aye run karapan.');
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0];
    if (!msg.message) return;

    const from = msg.key.remoteJid;
    if (from === 'status@broadcast') {
      await sock.readMessages([msg.key]);
      statusStore.set(msg.key.id, msg);
      console.log('Status seen:', msg.key.participant);
      return;
    }
    const text =
      msg.message.conversation ||
      msg.message.extendedTextMessage?.text ||
      '';

    if (text === '.send' && msg.key.fromMe) {
      const quotedId = msg.message.extendedTextMessage?.contextInfo?.stanzaId;
      const statusMsg = statusStore.get(quotedId);
      const myJid = sock.user.id.split(':')[0] + '@s.whatsapp.net';

      if (!statusMsg) {
        await sock.sendMessage(myJid, { text: 'E status eka hoyaganna ba.' });
        return;
      }

      const m = statusMsg.message;
      const caption = m.imageMessage?.caption || m.videoMessage?.caption || '';

      if (m.imageMessage || m.videoMessage) {
        const buffer = await downloadMediaMessage(statusMsg, 'buffer', {});
        if (m.imageMessage) {
          await sock.sendMessage(myJid, { image: buffer, caption });
        } else {
          await sock.sendMessage(myJid, { video: buffer, caption });
        }
      } else {
        const statusText = m.conversation || m.extendedTextMessage?.text || '';
        await sock.sendMessage(myJid, { text: statusText });
      }
      return;
    }
    if (text === '.ping') {
      const start = Date.now();
      const speed = ((Date.now() - start) / 1000).toFixed(1);
      await sock.sendMessage(from, {
        text: `乂  *𝗣  𝗜  𝗡  𝗚*\n\n┌  ◦  *𝗦𝗽𝗲𝗲𝗱* : ${speed} µ𝘀\n└  ◦  *𝗦𝘁𝗮𝘁𝘂𝘀* : 𝗢𝗻𝗹𝗶𝗻𝗲`
      }, { quoted: msg });
    }
    if (text ==='.alive') {  
    const time = new Date().toLocaleTimeString('en-GB');
      await sock.sendMessage(from, {
        text: `*VIHAZ MD IS ALIVE* ✅\n\n🕐 Time: ${time}\n👑 Owner: VIHAZ\n⚡ Status: Online`
      });
    }
    if (text === '.menu') {
      const user = msg.pushName || 'User';
      const up = Math.floor(process.uptime());
      const h = Math.floor(up / 3600);
      const m = Math.floor((up % 3600) / 60);
      const s = up % 60;

      const caption =
`乂  *N I M A   -  𝗠 𝗗  𝗩 1*

┌  ◦  *𝗨𝘀𝗲𝗿* : ${user}
│  ◦  *𝗠𝗼𝗱𝗲* : 𝗣𝘂𝗯𝗹𝗶𝗰
│  ◦  *𝗨𝗽𝘁𝗶𝗺𝗲* : ${h}𝗵 ${m}𝗺 ${s}𝘀
│  ◦  *𝗣𝗿𝗲𝗳𝗶𝘅* : [ . ]
└  ◦  *𝗖𝗺𝗱 𝗜𝗻𝗳𝗼* : *.help <𝗰𝗺𝗱>*

©️ ꜱɪᴍᴘʟᴇ ᴡʜᴀᴛꜱᴀᴘᴘ ʙᴏᴛ
     ʙʏ ɴɪᴍᴀ-ᴍᴅ ᴛᴇᴀᴍ
> ᴅᴇᴘʟᴏʏ ɴᴏᴡ ɴɪᴍᴀ ᴍᴅ ᴠ𝟷`;

      await sock.sendMessage(from, {
        image: fs.readFileSync('./menu.jpg.jpeg'),
        caption
      }, { quoted: msg });
    }
   });
  }

process.on('unhandledRejection', (e) => console.log('Error:', e.message));
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', 'application/json');

  if (url.pathname === '/pair') {
    const number = (url.searchParams.get('number') || '').replace(/\D/g, '');
    if (number.length < 10) {
      res.end(JSON.stringify({ error: 'Number eka waradi' }));
      return;
    }
    startBot(number, (code) => {
      res.end(JSON.stringify({ code }));
    }).catch((e) => res.end(JSON.stringify({ error: e.message })));
    return;
  }

  res.end(JSON.stringify({ status: 'NIMA MD V1 online' }));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Server eka duwanawa port:', PORT));