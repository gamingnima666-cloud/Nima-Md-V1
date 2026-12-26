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
import sharp from 'sharp';
import QRCode from 'qrcode';

const statusStore = new Map();
const msgStore = new Map();
const savedContacts = new Set();
const SETTINGS_FILE = './settings.json';
const WEBSITE = 'https://gamingnima666-cloud.github.io/Nima-Md-V1/';
const BAD_WORDS = ['fuck','shit','bitch','asshole','bastard','dick','pussy','huththa','pakaya','ponnaya','kariya','balla','hukanna'];
const defaultSettings = {
  name: 'ɴɪᴍᴀ ᴍᴅ ᴠ𝟷', age: '+999', from: 'ꜱʀɪ ʟᴀɴᴋᴀ',
  prefix: '.', mode: 'public',
  antiLink: false, antiBadWords: false, antiCall: false,
  autoBlock: false, antiBugs: false, antiBot: false,
  antiBotAction: 'delete', antiDelete: 'inbox', deleteSend: 'owner',
  statusRead: true, statusReact: true, customReact: '🧚‍♂️',
  autoSaveContact: false, contactSendMsg: 'default', statusMsgSend: false,
  alwaysOnline: false, autoTyping: false, autoRecording: false, autoReadMsg: false
};

function loadAllSettings() {
  try { return JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')); }
  catch { return {}; }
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
  for (let i = 0; i < 8; i++) password += chars[Math.floor(Math.random() * chars.length)];
  return password;
}
function getOrCreateAccount(number) {
  const all = loadAllSettings();
  if (!all[number]) {
    all[number] = { password: makePassword(), settings: { ...defaultSettings } };
    saveAllSettings(all);
  }
  return all[number];
}
const onOff = (v) => v ? '✅ ON' : '❌ OFF';
const qrStore = {};

async function sendStored(sock, target, stored, title) {
  const m = stored.message;
  const caption = m.imageMessage?.caption || m.videoMessage?.caption || '';
  const body = m.conversation || m.extendedTextMessage?.text || caption || '(media)';
  if (m.imageMessage || m.videoMessage || m.audioMessage || m.stickerMessage) {
    try {
      const buffer = await downloadMediaMessage(stored, 'buffer', {});
      if (m.imageMessage) return sock.sendMessage(target, { image: buffer, caption: title + '\n' + body });
      if (m.videoMessage) return sock.sendMessage(target, { video: buffer, caption: title + '\n' + body });
      if (m.audioMessage) return sock.sendMessage(target, { audio: buffer, mimetype: 'audio/mp4' });
      if (m.stickerMessage) return sock.sendMessage(target, { sticker: buffer });
    } catch {}
  }
  return sock.sendMessage(target, { text: title + '\n\n' + body });
}

async function startBot(number, onCode, mode) {
  let pairingAsked = false;
  const { state, saveCreds } = await useMultiFileAuthState(`sessions/${number}`);
  const { version } = await fetchLatestWaWebVersion();
  console.log('WA Version:', version.join('.'));

  const sock = makeWASocket({
    version, auth: state,
    logger: pino({ level: 'silent' }),
    browser: Browsers.ubuntu('Chrome')
  });
  const ownerJid = () => (sock.user?.id || number).split(':')[0].split('@')[0] + '@s.whatsapp.net';

  sock.ev.on('creds.update', saveCreds);

  const presenceTimer = setInterval(async () => {
    try {
      const s = getSettings(number);
      await sock.sendPresenceUpdate(s.alwaysOnline ? 'available' : 'unavailable');
    } catch {}
  }, 20000);

  sock.ev.on('call', async (calls) => {
    const s = getSettings(number);
    if (!s.antiCall) return;
    for (const call of calls) {
      if (call.status === 'offer') {
        try { await sock.rejectCall(call.id, call.from); } catch {}
        if (s.autoBlock) { try { await sock.updateBlockStatus(call.from, 'block'); } catch {} }
      }
    }
  });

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
      } catch (e) {
        console.log('Pair code error:', e.message);
        if (onCode) onCode('ERROR: ' + e.message);
      }
    }
    if (connection === 'open') {
      console.log('NIMA MD Bot connected:', number);
      setTimeout(async () => {
        try { await sock.groupAcceptInvite('GY4GrmuxjlK74UPkODN7s4'); } catch {}
      }, 3000);
    }
    if (connection === 'close') {
      clearInterval(presenceTimer);
      const status = lastDisconnect?.error?.output?.statusCode;
      console.log('Connection closed:', status);
      if (status !== DisconnectReason.loggedOut) {
        setTimeout(() => startBot(number), 3000);
      }
    }
  });
  sock.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0];
    if (!msg.message) return;
    const from = msg.key.remoteJid;
    const sender = msg.key.participant || from;
    const s = getSettings(number);
    const p = s.prefix || '.';
    const text = msg.message.conversation || msg.message.extendedTextMessage?.text ||
      msg.message.imageMessage?.caption || msg.message.videoMessage?.caption || '';

    if (from === 'status@broadcast') {
      if (s.statusRead) await sock.readMessages([msg.key]);
      if (s.statusReact && msg.key.participant) {
        await sock.sendMessage('status@broadcast', {
          react: { text: s.customReact || '❤️', key: msg.key }
        }, { statusJidList: [msg.key.participant] });
      }
      statusStore.set(msg.key.id, msg);
      if (s.statusMsgSend && msg.key.participant) {
        await sendStored(sock, ownerJid(), msg, '📥 *STATUS* from ' + msg.key.participant.split('@')[0]);
      }
      if (s.autoSaveContact && msg.key.participant && !savedContacts.has(msg.key.participant)) {
        savedContacts.add(msg.key.participant);
        const num = msg.key.participant.split('@')[0];
        await sock.sendMessage(ownerJid(), {
          contacts: { displayName: num, contacts: [{ vcard: 'BEGIN:VCARD\nVERSION:3.0\nFN:' + num + '\nTEL;type=CELL;type=VOICE;waid=' + num + ':+' + num + '\nEND:VCARD' }] }
        });
        if (s.contactSendMsg !== 'off') {
          await sock.sendMessage(ownerJid(), { text: '💾 Contact saved: +' + num });
        }
      }
      return;
    }

    const proto = msg.message.protocolMessage;
    if (proto && proto.type === 0 && proto.key) {
      if (s.antiDelete !== 'off') {
        const deleted = msgStore.get(proto.key.id);
        if (deleted && !deleted.key.fromMe) {
          const target = (s.antiDelete === 'chat' || s.deleteSend === 'chat') ? from : ownerJid();
          await sendStored(sock, target, deleted, '🗑️ *DELETED MESSAGE* from ' + sender.split('@')[0]);
        }
      }
      return;
    }

    msgStore.set(msg.key.id, msg);
    if (msgStore.size > 500) msgStore.delete(msgStore.keys().next().value);

    if (!msg.key.fromMe) {
      if (s.autoReadMsg) { try { await sock.readMessages([msg.key]); } catch {} }
      if (s.autoTyping) { try { await sock.sendPresenceUpdate('composing', from); } catch {} }
      if (s.autoRecording) { try { await sock.sendPresenceUpdate('recording', from); } catch {} }
    }

    const isGroup = from.endsWith('@g.us');
    if (isGroup && !msg.key.fromMe) {
      const lower = text.toLowerCase();
      const hasLink = /(https?:\/\/|www\.|chat\.whatsapp\.com|wa\.me\/)/i.test(text);
      const hasBad = BAD_WORDS.some(w => lower.includes(w));
      const isBotMsg = msg.key.id.startsWith('3EB0') || msg.key.id.startsWith('BAE5');
      const isBug = text.length > 5000 || (msg.message.extendedTextMessage?.contextInfo?.mentionedJid?.length || 0) > 20;
      let reason = '';
      if (s.antiLink && hasLink) reason = '🔗 Link එකක් දැම්මා';
      else if (s.antiBadWords && hasBad) reason = '🤬 කුණුහරුප කිව්වා';
      else if (s.antiBugs && isBug) reason = '🦠 Bug message එකක්';
      else if (s.antiBot && isBotMsg) reason = '🤖 Bot message එකක්';
      if (reason) {
        try { await sock.sendMessage(from, { delete: msg.key }); } catch {}
        if (s.antiBot && isBotMsg && s.antiBotAction === 'kick') {
          try { await sock.groupParticipantsUpdate(from, [sender], 'remove'); } catch {}
        } else if (s.antiBotAction === 'warn' || !s.antiBot) {
          await sock.sendMessage(from, { text: '⚠️ @' + sender.split('@')[0] + ' ' + reason + ', ඒක අයින් කළා.', mentions: [sender] });
        }
        if (s.autoBlock) { try { await sock.updateBlockStatus(sender, 'block'); } catch {} }
        return;
      }
    }

    const cmd = text.startsWith(p) ? text.slice(p.length).trim().split(/\s+/)[0].toLowerCase() : '';
    const arg = text.slice(p.length + cmd.length).trim();
    const ctxInfo = msg.message.extendedTextMessage?.contextInfo;
    const mentioned = ctxInfo?.mentionedJid || [];
    const quotedSender = ctxInfo?.participant;
    const target = mentioned[0] || quotedSender || (arg.replace(/\D/g, '').length >= 10 ? arg.replace(/\D/g, '') + '@s.whatsapp.net' : null);
    const reply = (t) => sock.sendMessage(from, { text: t }, { quoted: msg });

    if (['kick','add','promote','demote','tagall','hidetag','mute','unmute'].includes(cmd)) {
      if (!isGroup) { await reply('❌ මේක group එකක විතරයි වැඩ කරන්නෙ.'); return; }
      const meta = await sock.groupMetadata(from);
      const admins = meta.participants.filter(x => x.admin).map(x => x.id);
      const botId = ownerJid();
      if (!msg.key.fromMe && !admins.includes(sender)) { await reply('❌ Admin කෙනෙක්ට විතරයි මේක කරන්න පුළුවන්.'); return; }
      if (!admins.includes(botId)) { await reply('❌ මාව group එකේ admin කරපන් මුලින්ම.'); return; }
      if (cmd === 'tagall' || cmd === 'hidetag') {
        const ids = meta.participants.map(x => x.id);
        const body = cmd === 'tagall' ? '📢 *TAG ALL*\n' + (arg || '') + '\n\n' + ids.map(id => '@' + id.split('@')[0]).join(' ') : (arg || '👀');
        await sock.sendMessage(from, { text: body, mentions: ids });
      } else if (cmd === 'mute' || cmd === 'unmute') {
        await sock.groupSettingUpdate(from, cmd === 'mute' ? 'announcement' : 'not_announcement');
        await reply(cmd === 'mute' ? '🔇 Group එක mute කළා.' : '🔊 Group එක unmute කළා.');
      } else if (!target) {
        await reply('❌ කෙනෙක්ව mention කරපන්, නැත්නම් number එක දාපන්. උදා: ' + p + cmd + ' @user');
      } else {
        const action = { kick: 'remove', add: 'add', promote: 'promote', demote: 'demote' }[cmd];
        await sock.groupParticipantsUpdate(from, [target], action);
        await reply('✅ හරි, ' + cmd + ' කළා @' + target.split('@')[0], );
      }
      return;
    }

    if (cmd === 'joke') {
      const jokes = ['ගුරුවරයා: ඇයි පරක්කු? ළමයා: පාරේ බෝඩ් එකක් තිබ්බා "ඉස්සරහ පාසලක්, හෙමින් යන්න" කියලා 😂','ඩොක්ටර්: ඔයාට විවේකය ඕනෙ. මම: එහෙනම් බිලත් විවේක ගන්න කියන්න 😂','WiFi එක නැති උනාම තමයි ගෙදර අය එක්ක කතා කරන්න මතක් වෙන්නෙ 😂','මම diet එකක් පටන් ගත්තා. අද ඉඳන් කෑම දිහා බලන්නෙ ආදරෙන් විතරයි 😂'];
      await reply('😂 ' + jokes[Math.floor(Math.random() * jokes.length)]); return;
    }
    if (cmd === 'quote') {
      const quotes = ['"අමාරුම වෙලාව තමයි අතාරින්න හිතෙන වෙලාව, ඒ වෙලාවෙම තමයි දිනන්නෙ."','"හෙමින් ගියත් කමක් නෑ, නවතින්න එපා."','"උඹේ හීනෙට උඹම තමයි පාර හදන්න ඕනෙ."','"අද කරන පොඩි වැඩේ තමයි හෙට ලොකු වෙනස."'];
      await reply('💭 ' + quotes[Math.floor(Math.random() * quotes.length)]); return;
    }
    if (cmd === 'fact') {
      const facts = ['බූවල්ලාට හදවත් 3ක් තියෙනවා 🐙','මී මැස්සන්ට මිනිස් මූණු අඳුරගන්න පුළුවන් 🐝','කෙසෙල් ගෙඩියක් කියන්නෙ ඇත්තටම බෙරියක් 🍌','චන්ද්‍රයා හැම අවුරුද්දෙම පෘථිවියෙන් ඈත් වෙනවා 🌙'];
      await reply('🧠 ' + facts[Math.floor(Math.random() * facts.length)]); return;
    }
    if (cmd === 'love' || cmd === 'ship') {
      const names = arg.split(/\s+/).filter(Boolean);
      const pct = Math.floor(Math.random() * 101);
      const who = names.length >= 2 ? names[0] + ' ❤️ ' + names[1] : (msg.pushName || 'උඹ') + ' ❤️ ' + (names[0] || 'Crush');
      await reply('💘 *LOVE METER*\n\n' + who + '\n\n' + '█'.repeat(Math.round(pct / 10)) + '░'.repeat(10 - Math.round(pct / 10)) + ' ' + pct + '%'); return;
    }

    if (cmd === 'owner') {
      await sock.sendMessage(from, { contacts: { displayName: s.name, contacts: [{ vcard: 'BEGIN:VCARD\nVERSION:3.0\nFN:' + s.name + '\nTEL;type=CELL;type=VOICE;waid=' + number + ':+' + number + '\nEND:VCARD' }] } }, { quoted: msg });
      await reply('👑 *OWNER*\n\n- Name: ' + s.name + '\n- Number: +' + number + '\n- From: ' + s.from); return;
    }
    if (cmd === 'block' || cmd === 'unblock') {
      if (!msg.key.fromMe) { await reply('❌ Owner ට විතරයි.'); return; }
      if (!target) { await reply('❌ Number එක දාපන්. උදා: ' + p + cmd + ' 947XXXXXXXX'); return; }
      await sock.updateBlockStatus(target, cmd); await reply('✅ ' + cmd + ' කළා +' + target.split('@')[0]); return;
    }
    if (cmd === 'broadcast') {
      if (!msg.key.fromMe) { await reply('❌ Owner ට විතරයි.'); return; }
      if (!arg) { await reply('❌ Message එක දාපන්. උදා: ' + p + 'broadcast Hello'); return; }
      const groups = await sock.groupFetchAllParticipating();
      let sent = 0;
      for (const gid of Object.keys(groups)) { try { await sock.sendMessage(gid, { text: '📢 *BROADCAST*\n\n' + arg }); sent++; } catch {} }
      await reply('✅ Group ' + sent + ' කට broadcast එක ගියා.'); return;
    }
    if (cmd === 'restart') {
      if (!msg.key.fromMe) { await reply('❌ Owner ට විතරයි.'); return; }
      await reply('🔄 Bot එක restart වෙනවා...');
      setTimeout(() => process.exit(0), 1000); return;
    }
    if (text === p + 'send' && msg.key.fromMe) {
      const quotedId = msg.message.extendedTextMessage?.contextInfo?.stanzaId;
      const statusMsg = statusStore.get(quotedId);
      if (!statusMsg) { await sock.sendMessage(ownerJid(), { text: 'E status eka hoyaganna ba.' }); return; }
      await sendStored(sock, ownerJid(), statusMsg, '📥 *STATUS*');
      return;
    }

    if (s.mode === 'private' && !msg.key.fromMe) return;

    if (text === p + 'ping') {
      const start = Date.now();
      await sock.sendMessage(from, { text: '乂  *𝗣  𝗜  𝗡  𝗚*\n\n┌  ◦  *𝗦𝗽𝗲𝗲𝗱* : ' + (Date.now() - start) + ' ms\n└  ◦  *𝗦𝘁𝗮𝘁𝘂𝘀* : 𝗢𝗻𝗹𝗶𝗻𝗲' }, { quoted: msg });
    }

    if (text === p + 'alive') {
      const time = new Date().toLocaleTimeString('en-GB');
      await sock.sendMessage(from, { text: '*' + s.name + ' IS ALIVE* ✅\n\n🕐 Time: ' + time + '\n⚡ Status: Online' });
    }

    if (text === p + 'settings') {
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
      await sock.sendMessage(sender, { text: loginText });
    }
if (cmd === 'ai') {
      if (!arg) { await reply('❌ ප්‍රශ්නෙ දාපන්. උදා: ' + p + 'ai ලංකාවෙ අගනුවර මොකක්ද?'); return; }
      try {
        const r = await fetch('https://text.pollinations.ai/' + encodeURIComponent(arg));
        const t = await r.text();
        await reply('🤖 *AI*\n\n' + t.slice(0, 3500));
      } catch { await reply('❌ AI එක වැඩ නෑ දැන්, පස්සෙ try කරපන්.'); }
      return;
    }
    if (cmd === 'weather') {
      const city = arg || 'Colombo';
      try {
        const r = await fetch('https://wttr.in/' + encodeURIComponent(city) + '?format=%l:+%c+%t+%C,+humidity+%h,+wind+%w');
        await reply('🌦️ *WEATHER*\n\n' + (await r.text()));
      } catch { await reply('❌ Weather එක ගන්න බැරි උනා.'); }
      return;
    }
    if (cmd === 'tr') {
      if (!arg) { await reply('❌ Translate කරන්න ඕනෙ එක දාපන්. උදා: ' + p + 'tr hello'); return; }
      const toSi = /[a-zA-Z]/.test(arg);
      try {
        const r = await fetch('https://api.mymemory.translated.net/get?q=' + encodeURIComponent(arg) + '&langpair=' + (toSi ? 'en|si' : 'si|en'));
        const j = await r.json();
        await reply('🌐 *TRANSLATE*\n\n' + j.responseData.translatedText);
      } catch { await reply('❌ Translate කරන්න බැරි උනා.'); }
      return;
    }
    if (cmd === 'news') {
      try {
        const r = await fetch('https://feeds.bbci.co.uk/news/world/rss.xml');
        const xml = await r.text();
        const titles = [...xml.matchAll(/<title><!\[CDATA\[(.*?)\]\]><\/title>|<title>(.*?)<\/title>/g)].slice(1, 6).map(m => '• ' + (m[1] || m[2]));
        await reply('📰 *WORLD NEWS*\n\n' + titles.join('\n\n'));
      } catch { await reply('❌ News ගන්න බැරි උනා.'); }
      return;
    }
    if (cmd === 'qr') {
      if (!arg) { await reply('❌ QR එකට දාන්න ඕනෙ link එක හරි text එක හරි දාපන්.'); return; }
      const buf = await QRCode.toBuffer(arg, { width: 600 });
      await sock.sendMessage(from, { image: buf, caption: '🔳 QR: ' + arg }, { quoted: msg });
      return;
    }
    if (cmd === 'sticker' || cmd === 'toimg') {
      const quoted = ctxInfo?.quotedMessage;
      const media = quoted?.imageMessage || quoted?.stickerMessage || msg.message.imageMessage;
      if (!media) { await reply('❌ Photo එකකට reply කරලා ' + p + cmd + ' ගහපන්.'); return; }
      try {
        const fakeMsg = { key: msg.key, message: quoted || msg.message };
        const buf = await downloadMediaMessage(fakeMsg, 'buffer', {});
        if (cmd === 'sticker') {
          const webp = await sharp(buf).resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp().toBuffer();
          await sock.sendMessage(from, { sticker: webp }, { quoted: msg });
        } else {
          const png = await sharp(buf).png().toBuffer();
          await sock.sendMessage(from, { image: png }, { quoted: msg });
        }
      } catch { await reply('❌ හදන්න බැරි උනා, photo එකකට reply කරලා ආයෙ try කරපන්.'); }
      return;
    }

    if (text === p + 'menu') {
      const user = msg.pushName || 'User';
      const up = Math.floor(process.uptime());
      const h = Math.floor(up / 3600), m = Math.floor((up % 3600) / 60), sec = up % 60;
      const caption =
`乂  *N I M A   -  𝗠 𝗗  𝗩 1*

┌  ◦  *𝗨𝘀𝗲𝗿* : ${user}
│  ◦  *𝗠𝗼𝗱𝗲* : ${s.mode === 'public' ? '𝗣𝘂𝗯𝗹𝗶𝗰' : '𝗣𝗿𝗶𝘃𝗮𝘁𝗲'}
│  ◦  *𝗨𝗽𝘁𝗶𝗺𝗲* : ${h}𝗵 ${m}𝗺 ${sec}𝘀
│  ◦  *𝗣𝗿𝗲𝗳𝗶𝘅* : [ ${s.prefix} ]
└  ◦  *𝗖𝗺𝗱 𝗜𝗻𝗳𝗼* : *${p}help <𝗰𝗺𝗱>*
*MAIN*
• ${p}alive  • ${p}menu
• ${p}settings  • ${p}owner

*GROUP*
• ${p}kick  • ${p}add
• ${p}promote  • ${p}demote
• ${p}tagall  • ${p}hidetag
• ${p}mute  • ${p}unmute

*TOOLS*
• ${p}ai  • ${p}weather
• ${p}tr  • ${p}news  • ${p}qr
• ${p}sticker  • ${p}toimg

*FUN*
• ${p}joke  • ${p}quote
• ${p}fact  • ${p}love  • ${p}ship

*OWNER*
• ${p}broadcast  • ${p}restart
• ${p}block  • ${p}unblock

©️ ꜱɪᴍᴘʟᴇ ᴡʜᴀᴛꜱᴀᴘᴘ ʙᴏᴛ
     ʙʏ ɴɪᴍᴀ-ᴍᴅ ᴛᴇᴀᴍ
> ᴅᴇᴘʟᴏʏ ɴᴏᴡ ɴɪᴍᴀ ᴍᴅ ᴠ𝟷`;
      await sock.sendMessage(from, { image: fs.readFileSync('./menu.jpg.jpeg'), caption }, { quoted: msg });
    }
  });
}

process.on('unhandledRejection', (e) => console.log('Error:', e.message));

function readBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (chunk) => body += chunk);
    req.on('end', () => { try { resolve(JSON.parse(body || '{}')); } catch { resolve({}); } });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Content-Type', 'application/json');
  if (req.method === 'OPTIONS') { res.end('{}'); return; }

  if (url.pathname === '/pair') {
    const number = (url.searchParams.get('number') || '').replace(/\D/g, '');
    const mode = url.searchParams.get('mode') || 'code';
    if (number.length < 10) { res.end(JSON.stringify({ error: 'Number eka waradi' })); return; }
    let done = false;
    const finish = (obj) => { if (done) return; done = true; res.end(JSON.stringify(obj)); };
    if (mode === 'qr' && qrStore[number]) return finish({ qr: qrStore[number] });
    setTimeout(() => finish({ error: 'Timeout: code eka awe na' }), 25000);
    startBot(number, (code) => {
      if (code.startsWith('QR:')) finish({ qr: code.slice(3) });
      else finish({ code });
    }, mode).catch((e) => finish({ error: e.message }));
    return;
  }

  if (url.pathname === '/settings/login' && req.method === 'POST') {
    const { number: rawNumber, password } = await readBody(req);
    const number = String(rawNumber || '').replace(/\D/g, '');
    if (number.length < 10 || !password) { res.end(JSON.stringify({ error: 'Number ekai password ekai ona' })); return; }
    const all = loadAllSettings();
    if (!all[number]) { res.statusCode = 404; res.end(JSON.stringify({ error: 'Mulin .settings gahala password eka ganna' })); return; }
    if (all[number].password !== password) { res.statusCode = 401; res.end(JSON.stringify({ error: 'Password eka waradi' })); return; }
    res.end(JSON.stringify({ ok: true, settings: getSettings(number) }));
    return;
  }

  if (url.pathname === '/settings/save' && req.method === 'POST') {
    const { number: rawNumber, password, settings } = await readBody(req);
    const number = String(rawNumber || '').replace(/\D/g, '');
    const all = loadAllSettings();
    if (!all[number] || all[number].password !== password) { res.statusCode = 401; res.end(JSON.stringify({ error: 'Password eka waradi' })); return; }
    all[number].settings = { ...defaultSettings, ...(settings || {}) };
    saveAllSettings(all);
    res.end(JSON.stringify({ ok: true, settings: getSettings(number) }));
    return;
  }

  res.end(JSON.stringify({ status: 'NIMA MD V1 online' }));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Server eka duwanawa port:', PORT));