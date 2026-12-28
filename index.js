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
import youtubedl from 'youtube-dl-exec';
import ffmpegPath from 'ffmpeg-static';
import { execFile } from 'child_process';
import os from 'os';
import path from 'path';
import webpmux from 'node-webpmux';
const YT_COOKIES_FILE = '/tmp/yt-cookies.txt';
if (process.env.YT_COOKIES) fs.writeFileSync(YT_COOKIES_FILE, process.env.YT_COOKIES);
const statusStore = new Map();
const msgStore = new Map();
const savedContacts = new Set();
const SETTINGS_FILE = './settings.json';
const WEBSITE = 'https://gamingnima666-cloud.github.io/Nima-Md-V1/';
const BAD_WORDS = ['fuck','shit','bitch','asshole','bastard','dick','pussy','huththa','pakaya','ponnaya','kariya','balla','hukanna'];
const defaultSettings = {
  name: 'ɴɪᴍᴀ ᴍᴅ ᴠ𝟷', age: '18+', from: 'ꜱʀɪ ʟᴀɴᴋᴀ',
  prefix: '.', mode: 'private',
  antiLink: false, antiBadWords: false, antiCall: false,
  autoBlock: false, antiBugs: false, antiBot: false,
  antiBotAction: 'delete', antiDelete: 'inbox', deleteSend: 'owner',
  statusRead: true, statusReact: true, customReact: '🧚‍♂️',
  autoSaveContact: false, contactSendMsg: 'default', statusMsgSend: false,
  alwaysOnline: true, autoTyping: false, autoRecording: false, autoReadMsg: false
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
  const { state, saveCreds } = await useMultiFileAuthState(`data/sessions/${number}`);
  const { version } = await fetchLatestWaWebVersion();
  console.log('WA Version:', version.join('.'));

  const sock = makeWASocket({
    version, auth: state,
    logger: pino({ level: 'silent' }),
    browser: Browsers.ubuntu('Chrome'),
    browser: Browsers.ubuntu('Chrome'),
markOnlineOnConnect: true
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
      saveBotUser(number + '@s.whatsapp.net', sock.user?.name || '', sock);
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

sock.ev.on('group-participants.update', async ({ id, participants, action }) => {
    try {
      const s2 = loadSettings(number);
      if (!s2.welcomeGroups?.includes(id)) return;
      const meta = await sock.groupMetadata(id);
      for (const user of participants) {
        const num = user.split('@')[0];
        if (action === 'add') await sock.sendMessage(id, { text: '👋 Welcome @' + num + '!\n\n🎉 *' + meta.subject + '* එකට සාදරයෙන් පිළිගන්නවා!\n👥 Members: ' + meta.participants.length, mentions: [user] });
        if (action === 'remove') await sock.sendMessage(id, { text: '👋 @' + num + ' group එකෙන් ගියා', mentions: [user] });
      }
    } catch (e) { console.log('welcome', e.message); }});

  sock.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0];
    if (!msg.message) return;
    const from = msg.key.remoteJid;
    const sender = msg.key.participant || from;
    if (!msg.key.fromMe) saveBotUser(sender, msg.pushName, sock);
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
    globalThis.afkMap = globalThis.afkMap || {};
    if (globalThis.afkMap[sender] && cmd !== 'afk') { delete globalThis.afkMap[sender]; await reply('👋 Welcome back බන්!'); }
    for (const jid of (msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [])) {
      if (globalThis.afkMap[jid]) await sock.sendMessage(from, { text: '💤 @' + jid.split('@')[0] + ' AFK: ' + globalThis.afkMap[jid].reason, mentions:[jid] }, { quoted: msg });
    }

s.antilinkGroups = s.antilinkGroups || [];
    s.welcomeGroups = s.welcomeGroups || [];
    if (isGroup && s.antilinkGroups.includes(from) && !msg.key.fromMe && /(chat\.whatsapp\.com|https?:\/\/|www\.)/i.test(text) && !['song','video','fb','ig','tiktok','ss'].includes(cmd)) {
      try {
        const meta2 = await sock.groupMetadata(from);
        const admins2 = meta2.participants.filter(x => x.admin).map(x => x.id);
        if (!admins2.includes(sender) && admins2.includes(ownerJid())) {
          await sock.sendMessage(from, { delete: msg.key });
          await sock.groupParticipantsUpdate(from, [sender], 'remove');
          await sock.sendMessage(from, { text: '🚫 @' + sender.split('@')[0] + ' link දාපු නිසා kick කළා!', mentions: [sender] });
          return;
        }
      } catch (e) { console.log('antilink', e.message); }
    }
    if (cmd === 'antilink' || cmd === 'welcome') {
      if (!isGroup) { await reply('❌ මේක group එකක විතරයි බන්'); return; }
      const list = cmd === 'antilink' ? s.antilinkGroups : s.welcomeGroups;
      if (arg === 'on') { if (!list.includes(from)) list.push(from); await reply('✅ ' + cmd + ' ON කළා'); }
      else if (arg === 'off') { const i = list.indexOf(from); if (i > -1) list.splice(i, 1); await reply('❌ ' + cmd + ' OFF කළා'); }
      else await reply('ℹ️ ' + cmd + ': ' + (list.includes(from) ? 'ON ✅' : 'OFF ❌') + '\n' + p + cmd + ' on / off');
      return;
    }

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
- Mode: ${s.mode === 'private' ? '🌐 Public' : '🔒 Private'}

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

    if (cmd === 'song' || cmd === 'video' || cmd === 'fb' || cmd === 'ig') {
      if (!arg) { await reply('❌ Link එක හරි නම හරි දාපන්. උදා: ' + p + cmd + ' https://...'); return; }
      await reply('⏳ Download වෙනවා, පොඩ්ඩක් ඉඳපන්...');
      try {
        const isUrl = /^https?:\/\//.test(arg);
        const targetUrl = isUrl ? arg : 'ytsearch1:' + arg;
        const format = cmd === 'song' ? 'bestaudio[ext=m4a]/bestaudio' : 'best[ext=mp4][height<=720]/best[height<=720]/best';
        const out = await youtubedl(targetUrl, { getUrl: true, format, noWarnings: true, noPlaylist: true, cookies:YT_COOKIES_FILE, jsRuntimes:'node',
        remoteComponents:'eje:github' });
        const dlUrl = String(out).trim().split('\n')[0];
        if (!dlUrl.startsWith('http')) throw new Error('no url');
        if (cmd === 'song') {
          await sock.sendMessage(from, { audio: { url: dlUrl }, mimetype: 'audio/mp4' }, { quoted: msg });
        } else {
          await sock.sendMessage(from, { video: { url: dlUrl }, caption: '✅ ' + arg }, { quoted: msg });
        }
      } catch (e) {
        console.log('Download error:', e.message);
        await reply('❌ Download කරන්න බැරි උනා. Link එක public ද කියලා බලලා ආයෙ try කරපන්.');
      }
      return;
    }
    if (cmd === 'tiktok') {
      if (!arg) { await reply('❌ TikTok link එක දාපන්. උදා: ' + p + 'tiktok https://vm.tiktok.com/...'); return; }
      await reply('⏳ Download වෙනවා...');
      try {
        const r = await fetch('https://www.tikwm.com/api/?url=' + encodeURIComponent(arg) + '&hd=1');
        const j = await r.json();
        const d = j.data;
        if (!d) throw new Error('no data');
        if (d.images && d.images.length) {
          for (const img of d.images.slice(0, 5)) {
            await sock.sendMessage(from, { image: { url: img } }, { quoted: msg });
          }
        } else {
          await sock.sendMessage(from, { video: { url: d.hdplay || d.play }, caption: '🎵 ' + (d.title || 'TikTok') + '\n👤 @' + (d.author?.unique_id || '') }, { quoted: msg });
        }
      } catch (e) {
        console.log('TikTok error:', e.message);
        await reply('❌ TikTok එක download කරන්න බැරි උනා, link එක බලලා ආයෙ try කරපන්.');
      }
      return;
    }

  if (cmd === 'ping') { const t = Date.now(); await reply('🏓 Pong! ' + (Date.now() - t) + 'ms'); return; }
    if (cmd === 'runtime') { const u = process.uptime(); await reply('⏱️ Runtime: ' + Math.floor(u/3600) + 'h ' + Math.floor(u%3600/60) + 'm ' + Math.floor(u%60) + 's'); return; }
    if (cmd === 'time') { await reply('🕐 ' + new Date().toLocaleString('en-GB', { timeZone: 'Asia/Colombo' })); return; }
    if (cmd === 'coin') { await reply(Math.random() < 0.5 ? '🪙 Heads!' : '🪙 Tails!'); return; }
    if (cmd === 'dice') { await reply('🎲 ' + (Math.floor(Math.random()*6)+1)); return; }
    if (cmd === 'password') { const c='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%'; let pw=''; for(let i=0;i<14;i++) pw+=c[Math.floor(Math.random()*c.length)]; await reply('🔐 `' + pw + '`'); return; }
    if (cmd === 'calc') {
      if (!arg || !/^[0-9+\-*/(). %]+$/.test(arg)) { await reply('❌ උදා: ' + p + 'calc 25*4+10'); return; }
      try { await reply('🧮 ' + arg + ' = *' + Function('return (' + arg + ')')() + '*'); } catch { await reply('❌ වැරදි ගාණක් බන්'); }
      return;
    }
    if (cmd === 'tts') {
      if (!arg) { await reply('❌ උදා: ' + p + 'tts hello'); return; }
      const url = 'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=en&q=' + encodeURIComponent(arg.slice(0,200));
      await sock.sendMessage(from, { audio: { url }, mimetype: 'audio/mpeg', ptt: true }, { quoted: msg });
      return;
    }
    if (cmd === 'currency') {
      const [amt, cur1, cur2] = arg.toUpperCase().split(/\s+/);
      if (!amt || !cur1 || !cur2) { await reply('❌ උදා: ' + p + 'currency 100 USD LKR'); return; }
      try {
        const j = await (await fetch('https://open.er-api.com/v6/latest/' + cur1)).json();
        const rate = j.rates[cur2];
        if (!rate) throw new Error('x');
        await reply('💱 ' + amt + ' ' + cur1 + ' = *' + (amt*rate).toFixed(2) + ' ' + cur2 + '*');
      } catch { await reply('❌ Currency code එක වැරදියි වගේ'); }
      return;
    }
    if (cmd === 'define') {
      if (!arg) { await reply('❌ උදා: ' + p + 'define love'); return; }
      try {
        const j = await (await fetch('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(arg.split(' ')[0]))).json();
        const d = j[0].meanings[0].definitions[0];
        await reply('📖 *' + j[0].word + '*\n\n' + d.definition + (d.example ? '\n\n💬 _' + d.example + '_' : ''));
      } catch { await reply('❌ වචනෙ හම්බුනේ නෑ'); }
      return;
    }
    if (cmd === 'ss') {
      if (!arg) { await reply('❌ උදා: ' + p + 'ss google.com'); return; }
      const site = arg.startsWith('http') ? arg : 'https://' + arg;
      await sock.sendMessage(from, { image: { url: 'https://image.thum.io/get/width/1280/' + site }, caption: '🌐 ' + site }, { quoted: msg });
      return;
    }
    if (cmd === 'meme' || cmd === 'anime' || cmd === 'cat' || cmd === 'dog') {
      try {
        let img, cap = '';
        if (cmd === 'meme') { const j = await (await fetch('https://meme-api.com/gimme')).json(); img = j.url; cap = j.title; }
        if (cmd === 'anime') { const j = await (await fetch('https://api.waifu.pics/sfw/waifu')).json(); img = j.url; }
        if (cmd === 'cat') { const j = await (await fetch('https://api.thecatapi.com/v1/images/search')).json(); img = j[0].url; cap = '🐱'; }
        if (cmd === 'dog') { const j = await (await fetch('https://dog.ceo/api/breeds/image/random')).json(); img = j.message; cap = '🐶'; }
        await sock.sendMessage(from, { image: { url: img }, caption: cap }, { quoted: msg });
      } catch { await reply('❌ ගන්න බැරි උනා, ආයෙ try කරපන්'); }
      return;
    }
    if (cmd === 'link' || cmd === 'groupinfo') {
      if (!from.endsWith('@g.us')) { await reply('❌ මේක group එකක විතරයි බන්'); return; }
      try {
        const meta = await sock.groupMetadata(from);
        if (cmd === 'link') {
          const code = await sock.groupInviteCode(from);
          await reply('🔗 https://chat.whatsapp.com/' + code);
        } else {
          await reply('👥 *' + meta.subject + '*\n\n👤 Members: ' + meta.participants.length + '\n📝 ' + (meta.desc || 'Description එකක් නෑ'));
        }
      } catch { await reply('❌ Bot එක admin කරන්න ඕනෙ වෙන්න පුළුවන්'); }
      return;
    }
    if (cmd === 'vv' || cmd === 'blur') {
      const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
      const media = quoted?.imageMessage || quoted?.videoMessage || quoted?.viewOnceMessageV2?.message?.imageMessage || quoted?.viewOnceMessageV2?.message?.videoMessage;
      if (!media) { await reply('❌ Photo එකකට reply කරලා ' + p + cmd + ' ගහපන්'); return; }
      try {
        const buf = await downloadMediaMessage({ message: quoted }, 'buffer', {});
        if (cmd === 'blur') {
          const out = await sharp(buf).blur(18).jpeg().toBuffer();
          await sock.sendMessage(from, { image: out, caption: '🌫️ Blurred' }, { quoted: msg });
        } else if (media.mimetype?.startsWith('video')) {
          await sock.sendMessage(from, { video: buf, caption: media.caption || '' }, { quoted: msg });
        } else {
          await sock.sendMessage(from, { image: buf, caption: media.caption || '' }, { quoted: msg });
        }
      } catch (e) { console.log(cmd, e.message); await reply('❌ ගන්න බැරි උනා බන්'); }
      return;
    }

    if (cmd === 'img' || cmd === 'logo' || cmd === 'wallpaper') {
      if (!arg) { await reply('❌ උදා: ' + p + cmd + ' sunset beach'); return; }
      await reply('🎨 හදනවා, පොඩ්ඩක් ඉඳපන්...');
      const prompt = cmd === 'logo' ? 'modern logo design with text "' + arg + '", dark background, neon' : cmd === 'wallpaper' ? arg + ' wallpaper, ultra hd, vertical' : arg;
      const url = 'https://image.pollinations.ai/prompt/' + encodeURIComponent(prompt) + '?width=1024&height=1024&nologo=true&seed=' + Math.floor(Math.random()*99999);
      await sock.sendMessage(from, { image: { url }, caption: '🎨 ' + arg }, { quoted: msg });
      return;
    }
    if (cmd === 'pp') {
      const target = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0] || msg.message?.extendedTextMessage?.contextInfo?.participant || sender;
      try {
        const url = await sock.profilePictureUrl(target, 'image');
        await sock.sendMessage(from, { image: { url }, caption: '🖼️ @' + target.split('@')[0], mentions: [target] }, { quoted: msg });
      } catch { await reply('❌ Profile photo එකක් නෑ, නැත්නම් private'); }
      return;
    }
    if (cmd === 'take') {
      const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
      if (!quoted?.stickerMessage) { await reply('❌ Sticker එකකට reply කරලා ' + p + 'take ගහපන්'); return; }
      try {
        const buf = await downloadMediaMessage({ message: quoted }, 'buffer', {});
        const img = new webpmux.Image();
        await img.load(buf);
        const json = { 'sticker-pack-id': 'nima-md', 'sticker-pack-name': arg || 'ɴɪᴍᴀ ᴍᴅ ᴠ𝟷', 'sticker-pack-publisher': 'ɴɪᴍᴀ ᴍᴅ ᴛᴇᴀᴍ' };
        const exif = Buffer.concat([Buffer.from([0x49,0x49,0x2A,0x00,0x08,0x00,0x00,0x00,0x01,0x00,0x41,0x57,0x07,0x00]), Buffer.from([JSON.stringify(json).length,0,0,0,0x16,0,0,0]), Buffer.from(JSON.stringify(json))]);
        img.exif = exif;
        await sock.sendMessage(from, { sticker: await img.save(null) }, { quoted: msg });
      } catch (e) { console.log('take', e.message); await reply('❌ Sticker එක හරවන්න බැරි උනා'); }
      return;
    }
    if (cmd === 'lyrics') {
      if (!arg) { await reply('❌ උදා: ' + p + 'lyrics සින්දුවෙ නම'); return; }
      try {
        const j = await (await fetch('https://lrclib.net/api/search?q=' + encodeURIComponent(arg))).json();
        const song = j.find(x => x.plainLyrics);
        if (!song) throw new Error('x');
        await reply('🎵 *' + song.trackName + '*\n👤 ' + song.artistName + '\n\n' + song.plainLyrics.slice(0, 3500));
      } catch { await reply('❌ Lyrics හම්බුනේ නෑ බන්'); }
      return;
    }
    if (cmd === 'toaudio' || cmd === 'bass' || cmd === 'nightcore') {
      const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
      if (!quoted?.videoMessage && !quoted?.audioMessage) { await reply('❌ Video/voice එකකට reply කරලා ' + p + cmd + ' ගහපන්'); return; }
      await reply('🎧 හදනවා...');
      const inF = path.join(os.tmpdir(), 'in' + Date.now());
      const outF = path.join(os.tmpdir(), 'out' + Date.now() + '.mp3');
      try {
        fs.writeFileSync(inF, await downloadMediaMessage({ message: quoted }, 'buffer', {}));
        const filter = cmd === 'bass' ? ['-af', 'bass=g=18'] : cmd === 'nightcore' ? ['-af', 'asetrate=44100*1.25,aresample=44100'] : [];
        await new Promise((res, rej) => execFile(ffmpegPath, ['-y', '-i', inF, ...filter, outF], e => e ? rej(e) : res()));
        await sock.sendMessage(from, { audio: fs.readFileSync(outF), mimetype: 'audio/mpeg', ptt: cmd !== 'toaudio' }, { quoted: msg });
      } catch (e) { console.log(cmd, e.message); await reply('❌ හදන්න බැරි උනා'); }
      try { fs.unlinkSync(inF); fs.unlinkSync(outF); } catch {}
      return;
    }
    if (cmd === 'rps') {
      const choices = ['rock', 'paper', 'scissors'];
      const em = { rock: '🪨', paper: '📄', scissors: '✂️' };
      const mine = choices[Math.floor(Math.random()*3)];
      if (!choices.includes(arg.toLowerCase())) { await reply('❌ ' + p + 'rps rock / paper / scissors'); return; }
      const you = arg.toLowerCase();
      const win = (you==='rock'&&mine==='scissors')||(you==='paper'&&mine==='rock')||(you==='scissors'&&mine==='paper');
      await reply(em[you] + ' vs ' + em[mine] + '\n\n' + (you===mine ? '🤝 Draw!' : win ? '🎉 උඹ දින්නා!' : '😎 මම දින්නා!'));
      return;
    }
    if (cmd === 'slot') {
      const items = ['🍒','🍋','🍇','⭐','💎','7️⃣'];
      const r = [0,0,0].map(() => items[Math.floor(Math.random()*items.length)]);
      await reply('🎰 | ' + r.join(' | ') + ' |\n\n' + (r[0]===r[1]&&r[1]===r[2] ? '🎉 JACKPOT!' : r[0]===r[1]||r[1]===r[2] ? '✨ පොඩි win එකක්!' : '😅 ආයෙ try කරපන්'));
      return;
    }
    if (cmd === 'truth' || cmd === 'dare') {
      const truths = ['උඹගෙ ලොකුම බය මොකක්ද?','කවදාවත් කාටවත් කියලා නැති රහසක් කියපන්','උඹ crush එක කවුද?','අන්තිමට බොරු කිව්වෙ කවද්ද, මොකක්ද?','Phone එකේ අන්තිම search එක මොකක්ද?'];
      const dares = ['Group එකේ කෙනෙක්ට compliment එකක් දාපන්','Voice එකෙන් සින්දුවක් කියපන්','උඹගෙ අන්තිම photo එක දාපන්','විනාඩි 5ක් emoji වලින් විතරක් chat කරපන්','Status එකට විහිළු photo එකක් දාපන්'];
      const list = cmd === 'truth' ? truths : dares;
      await reply((cmd==='truth'?'🤔 *Truth:* ':'🔥 *Dare:* ') + list[Math.floor(Math.random()*list.length)]);
      return;
    }
    if (cmd === 'couple') {
      if (!isGroup) { await reply('❌ Group එකක විතරයි බන්'); return; }
      const meta = await sock.groupMetadata(from);
      const ids = meta.participants.map(x => x.id).sort(() => Math.random()-0.5);
      await sock.sendMessage(from, { text: '💑 අද couple එක:\n@' + ids[0].split('@')[0] + ' ❤️ @' + ids[1].split('@')[0] + '\n\n💘 Match: ' + (50+Math.floor(Math.random()*51)) + '%', mentions: [ids[0], ids[1]] }, { quoted: msg });
      return;
    }
    if (cmd === 'horoscope') {
      const signs = ['aries','taurus','gemini','cancer','leo','virgo','libra','scorpio','sagittarius','capricorn','aquarius','pisces'];
      if (!signs.includes(arg.toLowerCase())) { await reply('❌ උදා: ' + p + 'horoscope leo\n' + signs.join(', ')); return; }
      const luck = ['අද උඹට සුබ දවසක්, අලුත් අවස්ථාවක් එනවා ✨','සල්ලි පැත්තෙන් හොඳ ආරංචියක් එයි 💰','පරණ යාළුවෙක් හම්බෙයි අද 👋','අද පොඩ්ඩක් පරිස්සම් වෙයන්, ඉක්මන් තීරණ ගන්න එපා ⚠️','ආදරේ පැත්තෙන් හොඳ දවසක් ❤️','උඹගෙ මහන්සියට ප්‍රතිඵල ලැබෙන දවසක් 🏆'];
      const seed = new Date().getDate() + signs.indexOf(arg.toLowerCase());
      await reply('🔮 *' + arg.toUpperCase() + '*\n\n' + luck[seed % luck.length] + '\n🍀 Lucky number: ' + (seed % 9 + 1));
      return;
    }
    if (cmd === 'wiki') {
      if (!arg) { await reply('❌ උදා: ' + p + 'wiki Sri Lanka'); return; }
      try {
        let j = await (await fetch('https://si.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(arg))).json();
        if (!j.extract) j = await (await fetch('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(arg))).json();
        await reply('📚 *' + j.title + '*\n\n' + j.extract.slice(0, 1500));
      } catch { await reply('❌ හම්බුනේ නෑ බන්'); }
      return;
    }
    if (cmd === 'remind') {
      const m2 = arg.match(/^(\d+)(s|m|h)\s+(.+)$/);
      if (!m2) { await reply('❌ උදා: ' + p + 'remind 10m බෙහෙත් බොන්න'); return; }
      const ms = m2[1] * (m2[2]==='s'?1000:m2[2]==='m'?60000:3600000);
      if (ms > 86400000) { await reply('❌ උපරිම පැය 24යි බන්'); return; }
      await reply('⏰ හරි, ' + m2[1] + m2[2] + ' වලින් මතක් කරන්නම්');
      setTimeout(() => sock.sendMessage(from, { text: '⏰ @' + sender.split('@')[0] + ' මතක් කිරීම: *' + m2[3] + '*', mentions: [sender] }), ms);
      return;
    }
    if (cmd === 'poll') {
      const parts = arg.split('|').map(x => x.trim()).filter(Boolean);
      if (parts.length < 3) { await reply('❌ උදා: ' + p + 'poll හොඳද? | ඔව් | නෑ'); return; }
      await sock.sendMessage(from, { poll: { name: parts[0], values: parts.slice(1, 13), selectableCount: 1 } });
      return;
    }
    if (cmd === 'fancy') {
      if (!arg) { await reply('❌ උදා: ' + p + 'fancy hello'); return; }
      const small = {a:'ᴀ',b:'ʙ',c:'ᴄ',d:'ᴅ',e:'ᴇ',f:'ꜰ',g:'ɢ',h:'ʜ',i:'ɪ',j:'ᴊ',k:'ᴋ',l:'ʟ',m:'ᴍ',n:'ɴ',o:'ᴏ',p:'ᴘ',q:'ǫ',r:'ʀ',s:'ꜱ',t:'ᴛ',u:'ᴜ',v:'ᴠ',w:'ᴡ',x:'x',y:'ʏ',z:'ᴢ'};
      await reply(arg.toLowerCase().split('').map(ch => small[ch] || ch).join(''));
      return;
    }

s.coins = s.coins || {}; s.lastDaily = s.lastDaily || {}; s.warns = s.warns || {};
    if (cmd === 'daily' || cmd === 'balance' || cmd === 'leaderboard' || cmd === 'give') {
      if (cmd === 'daily') {
        const today = new Date().toDateString();
        if (s.lastDaily[sender] === today) { await reply('⏳ අද daily එක අරන් ඉවරයි බන්, හෙට එන්න'); return; }
        s.lastDaily[sender] = today;
        const amt = 100 + Math.floor(Math.random()*400);
        s.coins[sender] = (s.coins[sender]||0) + amt;
        await reply('🎁 Daily coins +' + amt + '\n💰 Balance: ' + s.coins[sender]);
      }
      if (cmd === 'balance') await reply('💰 උඹගෙ coins: *' + (s.coins[sender]||0) + '*');
      if (cmd === 'leaderboard') {
        const top = Object.entries(s.coins).sort((a,b)=>b[1]-a[1]).slice(0,10);
        if (!top.length) { await reply('🏆 තාම කවුරුත් coins අරන් නෑ, ' + p + 'daily ගහපන්'); return; }
        await sock.sendMessage(from, { text: '🏆 *Leaderboard*\n\n' + top.map((x,i)=>(i+1)+'. @'+x[0].split('@')[0]+' : '+x[1]+' 🪙').join('\n'), mentions: top.map(x=>x[0]) }, { quoted: msg });
      }
      if (cmd === 'give') {
        const target = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
        const amt = parseInt(arg.replace(/@\d+/g,'').trim());
        if (!target || !amt || amt < 1) { await reply('❌ උදා: ' + p + 'give @user 100'); return; }
        if ((s.coins[sender]||0) < amt) { await reply('❌ Coins මදි බන්, තියෙන්නෙ ' + (s.coins[sender]||0)); return; }
        s.coins[sender] -= amt; s.coins[target] = (s.coins[target]||0) + amt;
        await sock.sendMessage(from, { text: '💸 @'+sender.split('@')[0]+' → @'+target.split('@')[0]+' : '+amt+' 🪙', mentions:[sender,target] }, { quoted: msg });
      }
      return;
    }
    if (cmd === 'warn' || cmd === 'open' || cmd === 'close' || cmd === 'setname' || cmd === 'setdesc') {
      if (!isGroup) { await reply('❌ Group එකක විතරයි බන්'); return; }
      const meta = await sock.groupMetadata(from);
      const admins = meta.participants.filter(x=>x.admin).map(x=>x.id);
      if (!admins.includes(sender) && !msg.key.fromMe) { await reply('❌ Admin ලට විතරයි බන්'); return; }
      try {
        if (cmd === 'open') { await sock.groupSettingUpdate(from, 'not_announcement'); await reply('🔓 Group එක open කළා'); }
        if (cmd === 'close') { await sock.groupSettingUpdate(from, 'announcement'); await reply('🔒 Group එක close කළා, admin ලට විතරයි chat කරන්න පුළුවන්'); }
        if (cmd === 'setname') { if (!arg) { await reply('❌ නම දාපන්'); return; } await sock.groupUpdateSubject(from, arg); await reply('✅ නම වෙනස් කළා'); }
        if (cmd === 'setdesc') { if (!arg) { await reply('❌ විස්තරේ දාපන්'); return; } await sock.groupUpdateDescription(from, arg); await reply('✅ Description එක වෙනස් කළා'); }
        if (cmd === 'warn') {
          const target = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0] || msg.message?.extendedTextMessage?.contextInfo?.participant;
          if (!target) { await reply('❌ කෙනෙක්ව tag කරපන්'); return; }
          const key = from + ':' + target;
          s.warns[key] = (s.warns[key]||0) + 1;
          if (s.warns[key] >= 3) {
            s.warns[key] = 0;
            await sock.groupParticipantsUpdate(from, [target], 'remove');
            await sock.sendMessage(from, { text: '🚫 @'+target.split('@')[0]+' warnings 3ක් නිසා kick කළා!', mentions:[target] });
          } else {
            await sock.sendMessage(from, { text: '⚠️ @'+target.split('@')[0]+' warning ' + s.warns[key] + '/3', mentions:[target] }, { quoted: msg });
          }
        }
      } catch (e) { console.log(cmd, e.message); await reply('❌ Bot එක admin ද බලපන්'); }
      return;
    }
    if (cmd === 'afk') {
      globalThis.afkMap = globalThis.afkMap || {};
      globalThis.afkMap[sender] = { reason: arg || 'වැඩක්', time: Date.now() };
      await reply('💤 AFK දැම්මා: ' + (arg || 'වැඩක්'));
      return;
    }
    if (cmd === 'ocr') {
      const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
      if (!quoted?.imageMessage) { await reply('❌ Photo එකකට reply කරලා ' + p + 'ocr ගහපන්'); return; }
      await reply('🔍 කියවනවා...');
      try {
        const buf = await downloadMediaMessage({ message: quoted }, 'buffer', {});
        const form = new FormData();
        form.append('apikey', 'helloworld');
        form.append('base64Image', 'data:image/jpeg;base64,' + buf.toString('base64'));
        form.append('OCREngine', '2');
        const j = await (await fetch('https://api.ocr.space/parse/image', { method:'POST', body: form })).json();
        const txt = j.ParsedResults?.[0]?.ParsedText;
        await reply(txt ? '📝 *Text එක:*\n\n' + txt : '❌ අකුරු හම්බුනේ නෑ');
      } catch { await reply('❌ කියවන්න බැරි උනා'); }
      return;
    }
    if (cmd === 'shorturl') {
      if (!arg.startsWith('http')) { await reply('❌ Link එක දාපන්'); return; }
      try { await reply('🔗 ' + await (await fetch('https://tinyurl.com/api-create.php?url=' + encodeURIComponent(arg))).text()); }
      catch { await reply('❌ බැරි උනා'); }
      return;
    }
    if (cmd === 'crypto') {
      const ids = { btc:'bitcoin', eth:'ethereum', sol:'solana', doge:'dogecoin', xrp:'ripple', ada:'cardano', bnb:'binancecoin', usdt:'tether' };
      const id = ids[arg.toLowerCase()] || arg.toLowerCase();
      if (!arg) { await reply('❌ උදා: ' + p + 'crypto btc'); return; }
      try {
        const j = await (await fetch('https://api.coingecko.com/api/v3/simple/price?ids=' + id + '&vs_currencies=usd,lkr&include_24hr_change=true')).json();
        const d = j[id]; if (!d) throw new Error('x');
        await reply('🪙 *' + arg.toUpperCase() + '*\n💵 $' + d.usd.toLocaleString() + '\n🇱🇰 Rs. ' + d.lkr.toLocaleString() + '\n📈 24h: ' + (d.usd_24h_change||0).toFixed(2) + '%');
      } catch { await reply('❌ Coin එක හම්බුනේ නෑ'); }
      return;
    }
    if (cmd === 'gold') {
      try {
        const j = await (await fetch('https://api.gold-api.com/price/XAU')).json();
        await reply('🥇 *Gold*\n💵 $' + j.price.toFixed(2) + ' / ounce\n🇱🇰 පවුමක් (8g) ≈ $' + (j.price/31.1035*8).toFixed(2));
      } catch { await reply('❌ ගන්න බැරි උනා'); }
      return;
    }
    if (cmd === 'github') {
      if (!arg) { await reply('❌ උදා: ' + p + 'github torvalds'); return; }
      try {
        const j = await (await fetch('https://api.github.com/users/' + encodeURIComponent(arg.split(' ')[0]))).json();
        if (!j.login) throw new Error('x');
        await sock.sendMessage(from, { image:{url:j.avatar_url}, caption:'🐙 *'+j.name+'* (@'+j.login+')\n📝 '+(j.bio||'-')+'\n📦 Repos: '+j.public_repos+'\n👥 Followers: '+j.followers+'\n🔗 '+j.html_url }, { quoted: msg });
      } catch { await reply('❌ User හම්බුනේ නෑ'); }
      return;
    }
    if (cmd === 'ip') {
      if (!arg) { await reply('❌ උදා: ' + p + 'ip 8.8.8.8'); return; }
      try {
        const j = await (await fetch('http://ip-api.com/json/' + encodeURIComponent(arg.split(' ')[0]))).json();
        if (j.status !== 'success') throw new Error('x');
        await reply('🌐 *' + j.query + '*\n🏳️ ' + j.country + '\n🏙️ ' + j.city + ', ' + j.regionName + '\n🏢 ' + j.isp);
      } catch { await reply('❌ IP එක වැරදියි වගේ'); }
      return;
    }
    if (cmd === 'react') {
      const ctx = msg.message?.extendedTextMessage?.contextInfo;
      if (!ctx?.stanzaId) { await reply('❌ Message එකකට reply කරලා ' + p + 'react ❤️ ගහපන්'); return; }
      await sock.sendMessage(from, { react: { text: arg || '❤️', key: { remoteJid: from, id: ctx.stanzaId, participant: ctx.participant } } });
      return;
    }
    if (cmd === 'rate' || cmd === 'gay' || cmd === 'handsome') {
      const target = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0] || sender;
      let hash = 0; const str = target + cmd + new Date().toDateString();
      for (const ch of str) hash = (hash*31 + ch.charCodeAt(0)) % 1000;
      const label = cmd==='rate' ? '⭐ Rate: ' + (hash%10+1) + '/10' : cmd==='gay' ? '🏳️‍🌈 ' + (hash%101) + '%' : '😎 Handsome: ' + (hash%101) + '%';
      await sock.sendMessage(from, { text: '@' + target.split('@')[0] + '\n' + label, mentions:[target] }, { quoted: msg });
      return;
    }
    if (cmd === 'pick') {
      const opts = arg.split(',').map(x=>x.trim()).filter(Boolean);
      if (opts.length < 2) { await reply('❌ උදා: ' + p + 'pick ඔව්,නෑ,සමහරවිට'); return; }
      await reply('🎲 මම තෝරන්නෙ: *' + opts[Math.floor(Math.random()*opts.length)] + '*');
      return;
    }

    if (text === p + 'menu') {
      const user = msg.pushName || 'User';
      const up = Math.floor(process.uptime());
      const h = Math.floor(up / 3600), m = Math.floor((up % 3600) / 60), sec = up % 60;
      const caption =

`╭━━━〔 *ɴɪᴍᴀ ᴍᴅ ᴠ𝟷* 〕━━━╮
┃
┃ 👋 ʜᴇʟʟᴏ *${user}*
┃ ⚙️ ᴍᴏᴅᴇ : ${s.mode === 'private' ? '🌐 ᴘᴜʙʟɪᴄ' : '🔒 ᴘʀɪᴠᴀᴛᴇ'}
┃ ⏱️ ᴜᴘᴛɪᴍᴇ : ${h}ʜ ${m}ᴍ ${sec}s
┃ 🔣 ᴘʀᴇꜰɪx : [ ${s.prefix} ]
┃
┣━━〔 🏠 *ᴍᴀɪɴ* 〕━━
┃ ➤ ${p}alive
┃ ➤ ${p}menu
┃ ➤ ${p}settings
┃ ➤ ${p}owner
┃
┣━━〔 👥 *ɢʀᴏᴜᴘ* 〕━━
┃ ➤ ${p}link  •  ${p}groupinfo
┃ ➤ ${p}antilink  •  ${p}welcome
┃ ➤ ${p}kick  •  ${p}add
┃ ➤ ${p}promote  •  ${p}demote
┃ ➤ ${p}tagall  •  ${p}hidetag
┃ ➤ ${p}mute  •  ${p}unmute
┃ ➤ ${p}warn  •  ${p}open
┃ ➤ ${p}close  •  ${p}setname
┃ ➤ ${p}setdesc  •  ${p}afk
┃
┣━━〔 📥 *ᴅᴏᴡɴʟᴏᴀᴅ* 〕━━
┃ ➤ ${p}song  •  ${p}video
┃ ➤ ${p}tiktok  •  ${p}fb
┃ ➤ ${p}ig
┃
┣━━〔 🛠️ *ᴛᴏᴏʟꜱ* 〕━━
┃ ➤ ${p}ping  •  ${p}tts
┃ ➤ ${p}calc  •  ${p}currency
┃ ➤ ${p}wiki  •  ${p}remind
┃ ➤ ${p}poll  •  ${p}fancy
┃ ➤ ${p}ss  •  ${p}define
┃ ➤ ${p}ocr  •  ${p}shorturl
┃ ➤ ${p}crypto  •  ${p}gold
┃ ➤ ${p}github  •  ${p}ip
┃ ➤ ${p}vv  •  ${p}blur
┃ ➤ ${p}ai  •  ${p}weather
┃ ➤ ${p}tr  •  ${p}news
┃ ➤ ${p}qr  •  ${p}sticker
┃ ➤ ${p}toimg
┃
┣━━〔 🎭 *ꜰᴜɴ* 〕━━
┃ ➤ ${p}joke  •  ${p}quote
┃ ➤ ${p}meme  •  ${p}anime
┃ ➤ ${p}react  •  ${p}rate
┃ ➤ ${p}pick
┃ ➤ ${p}cat  •  ${p}dog
┃ ➤ ${p}coin  •  ${p}dice
┃ ➤ ${p}fact  •  ${p}love
┃ ➤ ${p}ship
┃
┣━━〔 🎨 *ᴀɪ / ᴍᴇᴅɪᴀ* 〕━━
┃ ➤ ${p}img  •  ${p}logo
┃ ➤ ${p}wallpaper  •  ${p}pp
┃ ➤ ${p}take  •  ${p}lyrics
┃ ➤ ${p}toaudio  •  ${p}bass
┃ ➤ ${p}nightcore
┃
┣━━〔 🎮 *ɢᴀᴍᴇꜱ* 〕━━
┃ ➤ ${p}rps  •  ${p}slot
┃ ➤ ${p}truth  •  ${p}dare
┃ ➤ ${p}couple  •  ${p}horoscope
┃
┣━━〔 💰 *ᴇᴄᴏɴᴏᴍʏ* 〕━━
┃ ➤ ${p}daily  •  ${p}balance
┃ ➤ ${p}leaderboard  •  ${p}give
┃
┣━━〔 👑 *ᴏᴡɴᴇʀ* 〕━━
┃ ➤ ${p}broadcast
┃ ➤ ${p}restart
┃ ➤ ${p}block  •  ${p}unblock
┃
╰━━━━━━━━━━━━━━━╯
   © ɴɪᴍᴀ ᴍᴅ ᴛᴇᴀᴍ
   ᴅᴇᴘʟᴏʏ ɴᴏᴡ ɴɪᴍᴀ ᴍᴅ ᴠ𝟷`;
      await sock.sendMessage(from, { image: fs.readFileSync('v3.jpeg'), caption }, { quoted: msg });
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
fs.mkdirSync('./data', { recursive: true });
let botUsersData = {};
try { botUsersData = JSON.parse(fs.readFileSync('./data/users.json', 'utf8')); } catch {}
function saveBotUser(sender, pushName, sock) {
  try {
    if (!sender || !sender.endsWith('@s.whatsapp.net')) return;
    const number = sender.split('@')[0];
    if (!botUsersData[number]) {
      botUsersData[number] = { name: pushName || 'Unknown', number, photo: '', plan: 'Free', joined: new Date().toISOString().slice(0,10), expire: '-', status: 'Active' };
      if (sock) sock.profilePictureUrl(sender, 'image').then(u => { botUsersData[number].photo = u; fs.writeFileSync('./data/users.json', JSON.stringify(botUsersData)); }).catch(() => {});
    } else if (pushName) botUsersData[number].name = pushName;
    fs.writeFileSync('./data/users.json', JSON.stringify(botUsersData));
  } catch {}
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Content-Type', 'application/json');
  if (req.method === 'OPTIONS') { res.end('{}'); return; }

  if (url.pathname === '/users') {
    if (url.searchParams.get('key') !== 'Nima2008@#') { res.end('[]'); return; }
    res.end(JSON.stringify(Object.values(botUsersData))); return;
  }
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
try {
  const sessDir = 'data/sessions';
try{let d=0;for(const n of fs.readdirSync(sessDir))for(const f of fs.readdirSync(sessDir+'/'+n)){const a=/(message|lid)-/.test(f)?36e5:/(identity|pre|sender|session)-/.test(f)?864e5:0;if(!a)continue;const p=sessDir+'/'+n+'/'+f;try{if(fs.statSync(p).mtimeMs<Date.now()-a){fs.unlinkSync(p);d++}}catch{}}console.log('CLEAN',d)}catch(e){}
  if (fs.existsSync(sessDir)) {
    for (const num of fs.readdirSync(sessDir)) {
      if (fs.existsSync(sessDir + '/' + num + '/creds.json')) {
        console.log('Reconnecting:', num);
        startBot(num, () => {});
      }
    }
  }
} catch (e) { console.log('Reconnect error:', e); }