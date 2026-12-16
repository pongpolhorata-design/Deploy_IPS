# 🛡️ Deploy_IPS — Nmap Port Scan IPS

ระบบป้องกันการบุกรุก (Intrusion Prevention System) ขนาดเล็กสำหรับ Windows ที่ตรวจจับการสแกนพอร์ต (เช่น Nmap) แบบ Real-time, **บล็อก IP ผู้โจมตีอัตโนมัติด้วย Windows Firewall** และส่งอีเมลแจ้งเตือนผู้ดูแลระบบ พร้อม Dashboard บนเว็บ

> ⚠️ โปรเจกต์นี้จัดทำเพื่อการศึกษาในสภาพแวดล้อมทดลอง (Lab) เท่านั้น ไม่ควรใช้แทน IPS/Firewall ระดับ Production

---

## ✨ ความสามารถ

- **ตรวจจับ Port Scan** — ดักจับแพ็กเก็ต TCP ขาเข้าด้วย Scapy แล้วนับจำนวนพอร์ตปลายทางที่แต่ละ IP พยายามเชื่อมต่อ เมื่อเกินค่า `THRESHOLD` จะถือว่าเป็นการสแกน
- **ระบุพอร์ตอันตราย** — ไฮไลต์เมื่อมีการสแกนพอร์ตสำคัญ

  | พอร์ต | บริการ | พอร์ต | บริการ |
  |---|---|---|---|
  | 21 | FTP | 443 | HTTPS |
  | 22 | SSH | 445 | SMB |
  | 23 | Telnet | 1433 | MSSQL |
  | 80 | HTTP | 3306 | MySQL |
  | 139 | NetBIOS | 3389 | RDP |

- **บล็อกอัตโนมัติ** — สร้างกฎ Windows Firewall ชื่อ `Block_Attacker_<IP>` ด้วย `netsh advfirewall`
- **แจ้งเตือนทางอีเมล** — ส่งอีเมลผ่าน Gmail SMTP ไปยังอีเมลที่ลงทะเบียนไว้บน Dashboard
- **Web Dashboard** — แสดงรายการแจ้งเตือนอัปเดตทุก 2 วินาที, สถานะการเชื่อมต่อ, สรุปจำนวน IP ที่ถูกบล็อก

## 🧱 โครงสร้างโปรเจกต์

```
Deploy_IPS/
├── detector.py          # Backend: Flask + Scapy sniffer + firewall + email
├── templates/
│   └── index.html       # หน้า Dashboard
├── static/
│   └── script.js        # ลงทะเบียนอีเมล, Logout, ดึงข้อมูล Alerts
├── .gitignore
└── README.md
```

> `detector.exe` (ไฟล์ build ด้วย PyInstaller) และตัวติดตั้ง Npcap **ไม่ถูกเก็บใน repo** — ดู [ความปลอดภัย](#-ความปลอดภัย)

## 📋 ความต้องการของระบบ

- Windows 10/11
- [Npcap](https://npcap.com/#download) — ติดตั้งโดยเลือก *"WinPcap API-compatible Mode"*
- สิทธิ์ **Administrator** (จำเป็นสำหรับการดักจับแพ็กเก็ตและเพิ่มกฎ Firewall)
- Python 3.10+ (กรณีรันจากซอร์สโค้ด) พร้อมแพ็กเกจ `flask` และ `scapy`

## ⚙️ การตั้งค่า

ระบบส่งอีเมลผ่าน Gmail ต้องใช้ **App Password** (ไม่ใช่รหัสผ่านบัญชีปกติ)

1. เปิด 2-Step Verification ในบัญชี Google
2. สร้าง App Password ที่ <https://myaccount.google.com/apppasswords>
3. ตั้งค่าผ่าน Environment Variables (ห้ามเขียนลงในโค้ด):

```powershell
setx IPS_SENDER_EMAIL "your-sender@gmail.com"
setx IPS_APP_PASSWORD "xxxxxxxxxxxxxxxx"
```

ใน `detector.py` ให้อ่านค่าแบบนี้:

```python
import os
SENDER_EMAIL = os.environ["IPS_SENDER_EMAIL"]
APP_PASSWORD = os.environ["IPS_APP_PASSWORD"]
```

## 🚀 การใช้งาน

**รันจากซอร์สโค้ด** (PowerShell แบบ Run as Administrator)

```powershell
pip install flask scapy
python detector.py
```

**รันจากไฟล์ exe** — คลิกขวาที่ `detector.exe` → *Run as administrator*

เมื่อเริ่มทำงาน เบราว์เซอร์จะเปิด Dashboard ที่ <http://127.0.0.1:5000> ให้อัตโนมัติ กรอกอีเมลเพื่อเริ่มรับการแจ้งเตือน

**Build เป็น exe ใหม่** (ต้อง build ใหม่ทุกครั้งที่แก้ `templates/` หรือ `static/` เพราะไฟล์ถูกรวมไว้ใน exe)

```powershell
pip install pyinstaller
pyinstaller --onefile --add-data "templates;templates" --add-data "static;static" detector.py
```

## 🧪 การทดสอบ

จากเครื่องอื่นในเครือข่าย Lab เดียวกัน:

```bash
nmap -sS -p 1-1000 <IP ของเครื่องที่รัน IPS>
```

Dashboard จะแสดง IP ผู้สแกนพร้อมสถานะ **🚫 Blocked IP** และมีอีเมลแจ้งเตือนส่งไปยังอีเมลที่ลงทะเบียนไว้

**ปลดบล็อก IP** (Administrator):

```powershell
netsh advfirewall firewall delete rule name="Block_Attacker_<IP>"
```

## 🔌 API

| Method | Endpoint | Body | คำอธิบาย |
|---|---|---|---|
| GET | `/` | — | หน้า Dashboard |
| GET | `/api/alerts` | — | รายการแจ้งเตือน (`time`, `ip`, `ports_count`, `latest_port`, `dangerous_ports`, `status`) |
| POST | `/api/register_email` | `{"email": "..."}` | ลงทะเบียนอีเมลรับแจ้งเตือน |
| POST | `/api/logout_email` | `{"email": "..."}` | ยกเลิกการรับแจ้งเตือน |

## 🔒 ความปลอดภัย

- **อย่า commit รหัสผ่าน / App Password ลงในโค้ดหรือไฟล์ exe** — ไฟล์ exe ที่ build ด้วย PyInstaller แตกไฟล์ดูค่าคงที่ข้างในได้ง่าย ให้ใช้ Environment Variables ตามหัวข้อการตั้งค่า
- Server ฟังที่ `0.0.0.0:5000` ทำให้ทุกเครื่องในเครือข่ายเปิด Dashboard และเพิ่ม/ลบอีเมลได้โดยไม่ต้องยืนยันตัวตน หากไม่จำเป็นให้เปลี่ยนเป็น `127.0.0.1`
- ไม่แจกจ่ายตัวติดตั้ง Npcap ใน repo เนื่องจากเงื่อนไขลิขสิทธิ์ของ Npcap ให้ดาวน์โหลดจากเว็บไซต์ทางการ
- IP ที่ถูกปลอมแปลง (spoofed) อาจทำให้ระบบบล็อก IP ของผู้บริสุทธิ์ได้ ควรตั้ง whitelist สำหรับ Gateway / DNS / เครื่องสำคัญ

## 🛠️ เทคโนโลยี

Python · Flask · Scapy · Npcap · Windows Firewall (`netsh`) · Gmail SMTP · HTML/CSS/JavaScript
