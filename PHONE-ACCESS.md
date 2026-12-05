# Opening Scan2Find on phones

1. `npm install` then `npm start`. The console prints lines like `on your phone: http://192.168.1.12:3000`.
2. Phone and laptop must be on the same Wi-Fi. Open that link on the phone, or scan the QR on the login page.
3. Windows: when asked, allow Node.js through the firewall on Private networks.
4. Room QR codes automatically use that network address instead of localhost (admin > Manage rooms > QR / Print all).
5. Different networks / public link: run a tunnel (e.g. `npx localtunnel --port 3000` or ngrok) or deploy, then start with
   `PUBLIC_URL=https://your-link npm start` (Windows PowerShell: `$env:PUBLIC_URL="https://your-link"; npm start`).
   Room QR codes and the login QR will then use that link.
Note: phones only allow the in-app camera scanner on https links. Over plain http the phone's own camera app still opens the room link and checks in.
