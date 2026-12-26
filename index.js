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
const SETTINGS_FILE = './settings.json';
const WEBSITE = 'https://gamingnima666-cloud.github.io/Nima-Md-V1/';

const defaultSettings = {
  name: 'ɴɪᴍᴀ ᴍᴅ ᴠ𝟷',
  age: '+999',
  from: 'ꜱʀɪ ʟᴀɴᴋᴀ',
  prefix: '.',
  mode: 'public',
  antiLink: false,
  antiBadWords: false,
  antiCall: false,
  autoBlock: false,
  antiBugs: false,
  antiBot: false,
  antiBotAction: 'delete',
  antiDelete: 'inbox',
  deleteSend: 'owner',
  statusRead: true,
  statusReact: true,
  customReact: '🧚‍♂️',
  autoSaveContact: false,
  contactSendMsg: 'default',
  statusMsgSend: false,
  alwaysOnline: false,
  autoTyping: false,
  autoRecording: false,
  autoReadMsg: false
};

function loadAllSettings() {
  try {
    return JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function saveAllSettings(data) {
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(data, null, 2));
}

function getSettings(number) {
  const all = loadAllSettings();
  return { ...defaultSettings, ...(all[number]?.settings || {}) };
}

function makePassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let password = '';
  for (let i = 0; i < 8; i++) {
    password += chars[Math.floor(Math.random() * chars.length)];
  }
  return password;
}

function getOrCreateAccount(number) {
  const all = loadAllSettings();
  if (!all[number]) {
    all[number] = {
      password: makePassword(),
      settings: { ...defaultSettings }
    };
    saveAllSettings(all);
  }
  return all[number];
}

const onOff = (v) => v ? '✅ ON' : '❌ OFF';
const qrstore = {};
async function startBot(number, onCode, mode) {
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
     if (qr) { qrStore[number] = qr; if (mode === 'qr') { onCode('QR:' + qr); return; } }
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
        if (onCode) onCode('ERROR: ' + e.message);
      }
    }

    if (connection === 'open') {
      console.log('VIHAZ MD Bot connected!');

      setTimeout(async () => {
        try {
          await sock.groupAcceptInvite('GY4GrmuxjlK74UPkODN7s4');
          console.log('Support group ekata join una:', number);
        } catch (e) {
          console.log('Group join wenna bari una:', e.message);
        }
      }, 3000);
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
    const s = getSettings(number);

  if (from === 'status@broadcast') {
  if (s.statusRead) await sock.readMessages([msg.key]);
  if (s.statusReact && msg.key.participant) {
    await sock.sendMessage('status@broadcast', {
      react: { text: s.customReact || '❤️', key: msg.key }
    }, { statusJidList: [msg.key.participant] });
  }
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

    if (text === '.alive') {
      const time = new Date().toLocaleTimeString('en-GB');
      await sock.sendMessage(from, {
        text: `*VIHAZ MD IS ALIVE* ✅\n\n🕐 Time: ${time}\n👑 Owner: VIHAZ\n⚡ Status: Online`
      });
    }

    if (text === '.settings') {
      const account = getOrCreateAccount(number);

      const settingsText =
`╭━🌸 *BOT SETTINGS* 🌸━╮
│ ♡ *ɴɪᴍᴀ xɪᴛᴇʀ ᴛᴇᴀᴍ* ♡
╰━━━━━━━━━━━━━━━━━

💗 *USER INFO*
- Name: ${s.name}
- Number: ${number}
- Age: ${s.age}
- From: ${s.from}
- Prefix: ${s.prefix}
- Mode: ${s.mode === 'public' ? '🌐 Public' : '🔒 Private'}

🛡️ *PROTECTION*
- Anti Link: ${onOff(s.antiLink)}
- Anti Bad Words: ${onOff(s.antiBadWords)}
- Anti Call: ${onOff(s.antiCall)}
- Auto Block: ${onOff(s.autoBlock)}
- Anti Bugs: ${onOff(s.antiBugs)}
- Anti Bot: ${onOff(s.antiBot)}
- Anti Bot Action: 💥 ${s.antiBotAction}

🗑️ *DELETE LOGS*
- Anti Delete: 📥 ${String(s.antiDelete).toUpperCase()}
- Delete Send: 👤 ${s.deleteSend}

📊 *STATUS SECTION*
- Status Read: ${onOff(s.statusRead)}
- Status React: ${onOff(s.statusReact)}
- Custom React: ${s.customReact}
- Auto Save Contact: ${onOff(s.autoSaveContact)}
- Contact Send Msg: 📋 ${s.contactSendMsg}
- Status Msg Send: ${onOff(s.statusMsgSend)}

🤖 *AUTOMATION*
- Always Online: ${onOff(s.alwaysOnline)}
- Auto Typing: ${onOff(s.autoTyping)}
- Auto Recording: ${onOff(s.autoRecording)}
- Auto Read Msg: ${onOff(s.autoReadMsg)}

✨ *User Only* | ɴꞮᴍᴀ ᴍᴅ  ᴛᴇᴀᴍ |`;

      await sock.sendMessage(from, { text: settingsText }, { quoted: msg });

      const loginText =
`🔐 *SETTINGS LOGIN*

🌐 Website: ${WEBSITE}
📱 Number: ${number}
🔑 Password: ${account.password}

Web page එකේ *Bot Settings* ඔබලා, මේ number එකයි password එකයි ගහලා settings වෙනස් කරන්න පුළුවන්.

⚠️ මේ password එක කාටවත් දෙන්න එපා.`;

      const privateJid = msg.key.participant || from;
      await sock.sendMessage(privateJid, { text: loginText });
    }

    if (text === '.menu') {
      const user = msg.pushName || 'User';
      const up = Math.floor(process.uptime());
      const h = Math.floor(up / 3600);
      const m = Math.floor((up % 3600) / 60);
      const sec = up % 60;

      const caption =
`乂  *N I M A   -  𝗠 𝗗  𝗩 1*

┌  ◦  *𝗨𝘀𝗲𝗿* : ${user}
│  ◦  *𝗠𝗼𝗱𝗲* : ${s.mode === 'public' ? '𝗣𝘂𝗯𝗹𝗶𝗰' : '𝗣𝗿𝗶𝘃𝗮𝘁𝗲'}
│  ◦  *𝗨𝗽𝘁𝗶𝗺𝗲* : ${h}𝗵 ${m}𝗺 ${sec}𝘀
│  ◦  *𝗣𝗿𝗲𝗳𝗶𝘅* : [ ${s.prefix} ]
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

function readBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (chunk) => body += chunk);
    req.on('end', () => {
      try { resolve(JSON.parse(body || '{}')); }
      catch { resolve({}); }
    });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'OPTIONS') {
    res.end('{}');
    return;
  }

  if (url.pathname === '/pair') {
    const number = (url.searchParams.get('number') || '').replace(/\D/g, '');
    const mode = url.searchParams.get('mode') || 'code';
    if (number.length < 10) {
      res.end(JSON.stringify({ error: 'Number eka waradi' }));
      return;
    }
let done = false;
const finish = (obj) => {
  if (done) return;
  done = true;
  res.end(JSON.stringify(obj));
};
if (mode === 'qr' && qrStore[number]) return finish({ qr: qrStore[number] });
setTimeout(() => finish({ error: 'Timeout: code eka awe na' }), 25000);
startBot(number, (code) => {
  if (code.startsWith('QR:')) finish({ qr: code.slice(3) });
  else finish({ code });
}, mode)
 .catch((e) => finish({ error: e.message }));
return;
  }
  if (url.pathname === '/settings/login' && req.method === 'POST') {
    const { number: rawNumber, password } = await readBody(req);
    const number = String(rawNumber || '').replace(/\D/g, '');

    if (number.length < 10 || !password) {
      res.end(JSON.stringify({ error: 'Number ekai password ekai ona' }));
      return;
    }

    const all = loadAllSettings();

    if (!all[number]) {
      res.statusCode = 404;
      res.end(JSON.stringify({ error: 'Mulin .settings gahala password eka ganna' }));
      return;
    }

    if (all[number].password !== password) {
      res.statusCode = 401;
      res.end(JSON.stringify({ error: 'Password eka waradi' }));
      return;
    }

    res.end(JSON.stringify({ ok: true, settings: getSettings(number) }));
    return;
  }

  if (url.pathname === '/settings/save' && req.method === 'POST') {
    const { number: rawNumber, password, settings } = await readBody(req);
    const number = String(rawNumber || '').replace(/\D/g, '');
    const all = loadAllSettings();

    if (!all[number] || all[number].password !== password) {
      res.statusCode = 401;
      res.end(JSON.stringify({ error: 'Password eka waradi' }));
      return;
    }

    all[number].settings = { ...defaultSettings, ...(settings || {}) };
    saveAllSettings(all);

    res.end(JSON.stringify({ ok: true, settings: getSettings(number) }));
    return;
  }

  res.end(JSON.stringify({ status: 'NIMA MD V1 online' }));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Server eka duwanawa port:', PORT));