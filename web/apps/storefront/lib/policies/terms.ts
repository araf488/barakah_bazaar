import { ROUTES } from '../routes';
import type { Policy } from './types';

/**
 * The agreement behind an order. The payment, cancelling and price lines describe what the API
 * enforces (src/modules/order, src/modules/payment); keep the two in step.
 */
export const TERMS: Policy = {
  path: ROUTES.terms,
  updatedOn: '2026-12-31',
  text: {
    en: {
      title: 'Terms and conditions',
      description:
        'The agreement between you and Barakah Bazaar: orders, prices, payment, delivery, reviews and complaints.',
      intro:
        'This is the agreement between you and Barakah Bazaar when you use the shop or place an order. We kept it short so that you can read all of it.',
      sections: [
        {
          id: 'who-we-are',
          heading: 'Who we are',
          blocks: [
            'Barakah Bazaar is an online grocery shop in Bangladesh. When you open an account or place an order, you accept these terms.',
            { to: 'contact', text: 'How to reach us' },
          ],
        },
        {
          id: 'account',
          heading: 'Your account',
          blocks: [
            [
              'You need to be 18 or older, or have a parent or guardian’s permission.',
              'Give us your real name, address and phone number, or we cannot deliver.',
              'Keep your password to yourself. If you think somebody else has used your account, change the password and tell us.',
              'We may close an account that is used for fraud or abuse.',
            ],
          ],
        },
        {
          id: 'orders',
          heading: 'Orders and prices',
          blocks: [
            'Prices are in Bangladeshi taka. You pay the total shown before you place the order, with the delivery charge and any discount in it. If a price has changed since you filled your cart, we show you the new one and ask first.',
            'An order is agreed when we confirm it. Before that we may have to turn it down: because something sold out, because we cannot deliver to the address, or because a price was plainly a mistake. Whatever you have paid then comes back in full.',
          ],
        },
        {
          id: 'payment',
          heading: 'Payment',
          blocks: [
            [
              'You can pay in cash when the order arrives, or online through SSLCommerz whenever the checkout offers it.',
              'Without an account you can order for up to 3,000 taka in cash, with no more than 2 such orders on the way to one phone number. We call that number before we pack the order, and may cancel it if we cannot reach you.',
              'If you choose to pay online, we hold the order for about 30 minutes while you pay. If the payment does not come through, the order is cancelled and you owe nothing.',
              'The payment company sometimes marks a payment as risky. We check those before we send the order, and may contact you.',
            ],
          ],
        },
        {
          id: 'delivery',
          heading: 'Delivery',
          blocks: [
            [
              'The delivery charge depends on your address. You see it before you place the order.',
              'Where we offer delivery times, you can choose one. Food that has to stay cold travels only in those times.',
              'An order you have paid for in full reaches you within 5 days in the same city, and within 10 days anywhere else we deliver. Fresh food comes sooner.',
              'Please make sure somebody can receive the order. If we cannot reach you by phone or at the door, we may cancel it.',
            ],
          ],
        },
        {
          id: 'products',
          heading: 'Our products',
          blocks: [
            'Photos show a product as closely as we can, but a pack may look different. Read the label before you eat or use something, above all if you have an allergy. We do not sell anything past its expiry date.',
            'Everything we sell is meant to be halal. If you have a doubt about a product, ask us before you open it, and we will tell you what we know about where it comes from.',
          ],
        },
        {
          id: 'returns',
          heading: 'Cancelling, returns and refunds',
          blocks: [
            'These have a page of their own, which is part of these terms.',
            { to: 'refunds', text: 'Read about returns and refunds' },
          ],
        },
        {
          id: 'promo-codes',
          heading: 'Promo codes',
          blocks: [
            'A code works within its dates and limits, one code to an order. It cannot be exchanged for cash.',
          ],
        },
        {
          id: 'reviews',
          heading: 'Reviews',
          blocks: [
            'You can review a product once it has been delivered to you. We read every review before it appears, and leave out those with abuse, personal details or nothing about the product. We do not leave one out for being critical.',
          ],
        },
        {
          id: 'fair-use',
          heading: 'Fair use',
          blocks: [
            'Please do not try to break into the shop or disturb it, copy its content in bulk, or place orders you do not mean to accept.',
          ],
        },
        {
          id: 'responsibility',
          heading: 'What we answer for',
          blocks: [
            'We answer for the goods we sell and put our own mistakes right. We cannot answer for delays from things outside our control, such as floods, strikes, or power and network failures, but we will keep you informed.',
            'Nothing on this page takes away the rights that the consumer law of Bangladesh gives you.',
          ],
        },
        {
          id: 'complaints',
          heading: 'Complaints',
          blocks: [
            'Tell us what went wrong. We record every complaint and answer with a solution within 72 hours. You can also take a complaint to the Directorate of National Consumer Rights Protection at any time.',
            { to: 'contact', text: 'Make a complaint' },
          ],
        },
        {
          id: 'law-and-changes',
          heading: 'Law and changes',
          blocks: [
            'The law of Bangladesh applies to these terms. We may change them, and the date at the top changes too. An order follows the terms that were on this page the day you placed it.',
          ],
        },
      ],
    },
    bn: {
      title: 'শর্তাবলি',
      description:
        'বারাকাহ বাজারের সাথে আপনার সমঝোতা: অর্ডার, দাম, পেমেন্ট, ডেলিভারি, রিভিউ আর অভিযোগ।',
      intro:
        'এই দোকান ব্যবহার করলে বা অর্ডার করলে বারাকাহ বাজারের সাথে আপনার যে সমঝোতা হয়, তা এখানে লেখা আছে। ছোট করে লিখেছি, যাতে পুরোটা পড়তে পারেন।',
      sections: [
        {
          id: 'who-we-are',
          heading: 'আমরা কারা',
          blocks: [
            'বারাকাহ বাজার বাংলাদেশের একটি অনলাইন মুদি দোকান। অ্যাকাউন্ট খুললে বা অর্ডার করলে আপনি এই শর্তগুলো মেনে নিচ্ছেন।',
            { to: 'contact', text: 'আমাদের সাথে যোগাযোগ' },
          ],
        },
        {
          id: 'account',
          heading: 'আপনার অ্যাকাউন্ট',
          blocks: [
            [
              'বয়স অন্তত ১৮ বছর হতে হবে, নয়তো মা-বাবা বা অভিভাবকের অনুমতি লাগবে।',
              'সঠিক নাম, ঠিকানা আর ফোন নম্বর দিন, নইলে আমরা পৌঁছে দিতে পারব না।',
              'পাসওয়ার্ড কাউকে দেবেন না। অন্য কেউ আপনার অ্যাকাউন্ট ব্যবহার করেছে মনে হলে পাসওয়ার্ড বদলে আমাদের জানান।',
              'প্রতারণা বা অপব্যবহারে ব্যবহৃত অ্যাকাউন্ট আমরা বন্ধ করে দিতে পারি।',
            ],
          ],
        },
        {
          id: 'orders',
          heading: 'অর্ডার ও দাম',
          blocks: [
            'সব দাম বাংলাদেশি টাকায়। অর্ডার করার আগে যে মোট টাকা দেখানো হয়, আপনি সেটিই দেন। ডেলিভারি চার্জ আর ছাড় তার মধ্যেই ধরা থাকে। কার্টে রাখার পর কোনো দাম বদলালে নতুন দাম দেখিয়ে আগে আপনার সম্মতি নিই।',
            'আমরা নিশ্চিত করলে অর্ডারটি পাকা হয়। তার আগে কখনো কখনো অর্ডার ফিরিয়ে দিতে হতে পারে: পণ্য শেষ হয়ে গেলে, ওই ঠিকানায় পৌঁছানো না গেলে, বা দামে স্পষ্ট ভুল থাকলে। তখন আপনি যা দিয়েছেন তার পুরোটাই ফেরত পাবেন।',
          ],
        },
        {
          id: 'payment',
          heading: 'পেমেন্ট',
          blocks: [
            [
              'অর্ডার হাতে পেয়ে নগদে দিতে পারেন। চেকআউটে অনলাইন পেমেন্ট চালু থাকলে SSLCommerz-এর মাধ্যমে অনলাইনেও দিতে পারেন।',
              'অ্যাকাউন্ট ছাড়া ক্যাশ অন ডেলিভারিতে সর্বোচ্চ ৩,০০০ টাকার অর্ডার করা যায়, আর এক ফোন নম্বরে একসাথে এমন ২টির বেশি অর্ডার চলতে পারে না। প্যাক করার আগে ওই নম্বরে ফোন করি। ফোনে না পেলে অর্ডারটি বাতিল হতে পারে।',
              'অনলাইনে দিতে চাইলে প্রায় ৩০ মিনিট আমরা অর্ডারটি ধরে রাখি। এর মধ্যে টাকা না এলে অর্ডার বাতিল হয়ে যায়, আপনার কোনো দেনা থাকে না।',
              'পেমেন্ট প্রতিষ্ঠান কখনো কোনো পেমেন্টকে ঝুঁকিপূর্ণ বলে জানায়। সেগুলো যাচাই করে তবেই অর্ডার পাঠাই, দরকার হলে আপনার সাথে যোগাযোগ করি।',
            ],
          ],
        },
        {
          id: 'delivery',
          heading: 'ডেলিভারি',
          blocks: [
            [
              'ডেলিভারি চার্জ আপনার ঠিকানার ওপর নির্ভর করে। অর্ডার করার আগেই তা দেখতে পাবেন।',
              'যেখানে ডেলিভারির সময় বেছে নেওয়া যায়, সেখানে আপনার সুবিধার সময়টি নিন। যে খাবার ঠান্ডা রাখতে হয়, তা শুধু ওই সময়গুলোতেই যায়।',
              'পুরো টাকা আগে দেওয়া অর্ডার একই শহরে ৫ দিনের মধ্যে, আর আমাদের ডেলিভারি এলাকার অন্য জায়গায় ১০ দিনের মধ্যে পৌঁছায়। তাজা খাবার আরও আগে পৌঁছায়।',
              'অর্ডার নেওয়ার জন্য কেউ যেন থাকেন, খেয়াল রাখুন। ফোনে বা দরজায় কাউকে না পেলে অর্ডারটি বাতিল হতে পারে।',
            ],
          ],
        },
        {
          id: 'products',
          heading: 'আমাদের পণ্য',
          blocks: [
            'ছবিতে পণ্য যতটা সম্ভব ঠিকভাবে দেখাই, তবে প্যাকেট দেখতে আলাদা হতে পারে। খাওয়া বা ব্যবহারের আগে লেবেল পড়ে নিন, বিশেষ করে কোনো খাবারে অ্যালার্জি থাকলে। মেয়াদ পার হওয়া কোনো পণ্য আমরা বিক্রি করি না।',
            'আমরা চাই এই দোকানের প্রতিটি পণ্য হালাল হোক। কোনোটি নিয়ে মনে দ্বিধা থাকলে খোলার আগে আমাদের জিজ্ঞেস করুন। সেটি কোথা থেকে এসেছে, যা জানি সবটুকু বলব।',
          ],
        },
        {
          id: 'returns',
          heading: 'বাতিল, পণ্য ফেরত ও টাকা ফেরত',
          blocks: [
            'এর নিয়মগুলো আলাদা একটি পাতায় আছে। সেটিও এই শর্তের অংশ।',
            { to: 'refunds', text: 'পণ্য ও টাকা ফেরতের নিয়ম পড়ুন' },
          ],
        },
        {
          id: 'promo-codes',
          heading: 'প্রোমো কোড',
          blocks: [
            'প্রতিটি কোডের নিজের মেয়াদ আর সীমা আছে। এক অর্ডারে একটি কোডই চলে। কোডের বদলে নগদ টাকা দেওয়া হয় না।',
          ],
        },
        {
          id: 'reviews',
          heading: 'রিভিউ',
          blocks: [
            'পণ্য হাতে পাওয়ার পর রিভিউ দিতে পারবেন। দেখানোর আগে প্রতিটি রিভিউ আমরা পড়ি। গালিগালাজ, কারও ব্যক্তিগত তথ্য বা পণ্যের বাইরের কথা থাকলে সেটি দেখাই না। কিন্তু সমালোচনা আছে বলে কোনো রিভিউ বাদ দিই না।',
          ],
        },
        {
          id: 'fair-use',
          heading: 'সঠিক ব্যবহার',
          blocks: [
            'দোকানে অনুপ্রবেশ বা কাজে বাধা দেওয়ার চেষ্টা, একসাথে অনেক লেখা-ছবি কপি করা, কিংবা নেওয়ার ইচ্ছা ছাড়া অর্ডার করা থেকে বিরত থাকুন।',
          ],
        },
        {
          id: 'responsibility',
          heading: 'আমাদের দায়িত্ব',
          blocks: [
            'যে পণ্য বিক্রি করি তার দায়িত্ব আমাদের, আর নিজেদের ভুল আমরাই ঠিক করে দিই। বন্যা, ধর্মঘট, বিদ্যুৎ বা নেটওয়ার্ক বন্ধের মতো হাতের বাইরের কারণে দেরি হলে তার দায় নিতে পারি না, তবে খবরটি আপনাকে জানাব।',
            'বাংলাদেশের ভোক্তা আইনে আপনার যে অধিকার আছে, এই পাতার কোনো কথায় তা কমে না।',
          ],
        },
        {
          id: 'complaints',
          heading: 'অভিযোগ',
          blocks: [
            'কী সমস্যা হয়েছে আমাদের জানান। প্রতিটি অভিযোগ লিখে রাখি আর ৭২ ঘণ্টার মধ্যে সমাধান জানাই। চাইলে যেকোনো সময় জাতীয় ভোক্তা অধিকার সংরক্ষণ অধিদপ্তরেও অভিযোগ করতে পারেন।',
            { to: 'contact', text: 'অভিযোগ জানান' },
          ],
        },
        {
          id: 'law-and-changes',
          heading: 'আইন ও পরিবর্তন',
          blocks: [
            'এই শর্তগুলো বাংলাদেশের আইন অনুযায়ী চলে। আমরা শর্ত বদলাতে পারি, তখন উপরের তারিখও বদলাবে। যেদিন অর্ডার করেছেন, সেদিন এই পাতায় যে শর্ত ছিল আপনার অর্ডারে সেটিই চলবে।',
          ],
        },
      ],
    },
  },
};
