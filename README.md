# Didi Good Essentials Website

A responsive static website for **Didi Good Essentials**, a household cleaning products brand specializing in liquid soaps, disinfectants, bleach, toilet cleaners, and floor cleaning solutions.

The website is built with **HTML, CSS and a little plain JavaScript** and integrates **Google Forms** for customer inquiries, allowing visitors to contact the brand without requiring a backend or server-side code.

---

## 🌟 About Didi Good Essentials

**Didi Good Essentials** is a proudly owned brand dedicated to producing reliable, high-quality household cleaning solutions. Our products are carefully formulated with effective ingredients to remove stubborn stains, kill germs, and leave a fresh, long-lasting fragrance.

At Didi Good Essentials, cleanliness isn’t just a routine — it’s a standard.

---

## ✨ Website Features

- Clean, modern, and responsive design
- Hero section introducing the brand
- Product showcase with pricing
- About section highlighting brand values
- Embedded Google Form for customer contact
- Fully static (HTML, CSS and plain JavaScript, no build step)
- No backend or database required
- Easy deployment on GitHub Pages or any static host

---

## 🧼 Products Highlighted

- Liquid soaps
- Hand sanitizers
- Concentrated bleach
- Toilet cleaners
- Floor and disinfectant cleaning solutions

Each product is presented with an image, description, and price for easy browsing.

---

## 📬 Contact & Inquiries

The contact section uses **Google Forms**, embedded directly into the website using an `<iframe>`.

### How it works:
- Users submit messages via the form
- Submissions are sent as email notifications
- Responses are automatically stored in Google Sheets
- No backend configuration is required

### Notes:
- Google Forms does not support automatic redirects after submission
- A custom confirmation message is used instead

---

## 📂 Project Structure

```
├── index.html          the whole page
├── didigood.css        styles
├── didigood.js         suds animation, product picker, menu
├── didigood.html       redirect for links to the old address
└── assets/
    ├── fonts/          Gabarito and Hanken Grotesk (open licence)
    ├── images/         web-sized images used on the page
    └── originals/      full-size source images, not loaded by the page
```

## 🚀 Getting Started

1. Clone the repository:
   ```bash
   git clone https://github.com/your-username/didi-good-essentials.git

   
---
