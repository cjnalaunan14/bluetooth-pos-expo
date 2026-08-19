# Bluetooth POS System (Expo + React Native)

A mobile **Point‑of‑Sale (POS) application** built with **Expo + React Native**, designed for small businesses.  
Includes a dashboard, Bluetooth receipt printer integration, inventory management, credit/utang tracking, transaction history, and user profile customization.

---

## Getting Started

1. Install dependencies
   ```bash
   npm install
   ```

2. Start the app
   ```bash
   npx expo start
   ```

You can run the app in:
- Development build  
- Android emulator  
- iOS simulator  
- Expo Go for quick testing (limited features)

---

## Features
- Login system with authentication  
- Dashboard for quick stats and actions  
- Inventory management (add/edit/delete items)  
- Bluetooth receipt printer support  
- Customer tracking with date/time logs  
- Credit/utang management  
- Transaction history  
- User profile settings (store name, profile pic, etc.)

---

## Project Structure
```
point-of-sale/
│
├── assets/          # images, icons, logos
├── components/      # reusable UI components
├── screens/         # app screens (Dashboard, POS, History, Login, Profile)
├── navigation/      # navigators
├── context/         # global state (Auth, Inventory, Printer)
├── services/        # API calls, printer integration
├── utils/           # helper functions
├── hooks/           # custom React hooks
├── styles/          # global styles/theme
├── App.tsx          # main entry point
└── README.md        # project overview
```
