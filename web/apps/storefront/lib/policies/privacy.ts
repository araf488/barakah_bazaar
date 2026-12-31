import { ROUTES } from '../routes';
import type { Policy } from './types';

/**
 * What the shop keeps about people. Every line describes what the code does today: change this
 * when a new company, cookie or kind of detail is added.
 */
export const PRIVACY_POLICY: Policy = {
  path: ROUTES.privacy,
  updatedOn: '2026-12-31',
  text: {
    en: {
      title: 'Privacy policy',
      description: 'What Barakah Bazaar keeps about you, why, for how long, and who else sees it.',
      intro:
        'What we keep about you, why we keep it, and who else sees it. In short: we keep what it takes to bring your order to your door, and we never sell it.',
      sections: [
        {
          id: 'what-we-keep',
          heading: 'What we keep',
          blocks: [
            'We keep what you give us, and what your orders create:',
            [
              'Your account: your name, your email address, and your phone number if you add one. Your password is stored in a scrambled form that nobody here can read.',
              'Where we deliver: the names, phone numbers and addresses you save, or give with an order. If you order without an account you can add an email address, and we use it only for news of that order.',
              'Your orders: what you bought, how you paid, your delivery note, and what happened to the order.',
              'Your reviews. We show them without your name.',
              'Your sign-ins: the kind of browser and device, when it was used, and a shortened network address, so that you can see where you are signed in.',
            ],
            'Our server also keeps short technical records of requests, with the network address they came from. We use them to find faults and stop abuse.',
          ],
        },
        {
          id: 'what-for',
          heading: 'What we use it for',
          blocks: [
            [
              'To take, pack and deliver your order.',
              'To take payment, and to give money back.',
              'To send you messages about your account and your orders.',
              'To help you when you contact us.',
              'To keep accounts safe and stop fraud.',
              'To keep the sales records the law asks for.',
            ],
            'We do not send marketing messages. If that ever changes, we will ask you first.',
          ],
        },
        {
          id: 'who-else',
          heading: 'Who else sees it',
          blocks: [
            'We do not sell your details or give them to advertisers. These people and companies help us run the shop, and each gets only what its work needs:',
            [
              'Riders and delivery partners get the name, phone number, address and delivery note, and the cash to collect.',
              'SSLCommerz, when you pay online, gets your name, email address, phone number, address and the amount. You type your card or wallet details on its page, so we never see your full card number or your PIN.',
              'Brevo sends our emails, so it handles your email address and what the email says.',
              'Cloudflare carries traffic between you and the shop, protects it, and counts page visits without cookies.',
              'The company whose server the shop runs on stores the shop’s data.',
            ],
            'Some of these companies, and our server, are outside Bangladesh. We also hand over details when the law of Bangladesh requires it.',
          ],
        },
        {
          id: 'cookies',
          heading: 'Cookies',
          blocks: [
            'A cookie is a small note your browser keeps for a site. We use only the ones the shop needs, and none for advertising:',
            [
              'Your sign-in, so that you do not have to sign in on every page.',
              'Your cart, for 30 days, if you shop without signing in.',
              'If you order without an account: the delivery details you typed, for up to 2 hours, and the number and phone of your last order, for 30 days, so that you can see where it is.',
              'A number that names this browser, for up to 400 days, so that your list of signed-in devices is right.',
              'The language you are reading in.',
            ],
          ],
        },
        {
          id: 'how-long',
          heading: 'How long we keep it',
          blocks: [
            [
              'Your account, addresses and reviews: for as long as you have the account.',
              'Orders and payments: at least 6 years, because online shops have to keep sales records.',
              'Sign-in records: until that sign-in has fully expired.',
              'Copies in our backups: up to 60 days after the original is gone.',
            ],
          ],
        },
        {
          id: 'safety',
          heading: 'How we protect it',
          blocks: [
            'Everything between your phone and the shop travels encrypted. Our staff see only what their job needs, and what they change is recorded.',
            'If something ever puts your details at risk, we will tell you what happened and what to do.',
          ],
        },
        {
          id: 'your-choices',
          heading: 'What you can do',
          blocks: [
            'You can change your addresses and your password in your account at any time. You can also see every device you are signed in on, and sign any of them out.',
            { to: 'account', text: 'Open my account' },
            { to: 'security', text: 'See my devices' },
            'You can ask us for a copy of what we keep about you, ask us to correct your name or anything else that is wrong, or ask us to delete your account. We answer within 30 days. Records of orders you have already placed stay for as long as the law asks.',
            { to: 'contact', text: 'Contact us about your details' },
          ],
        },
        {
          id: 'children',
          heading: 'Children',
          blocks: [
            'The shop is for adults. If you are under 18, please order together with a parent or guardian.',
          ],
        },
        {
          id: 'changes',
          heading: 'When this page changes',
          blocks: [
            'The date at the top changes with it. If a change matters to details you have already given us, we will email you.',
          ],
        },
      ],
    },
    bn: {
      title: 'গোপনীয়তা নীতি',
      description:
        'বারাকাহ বাজার আপনার কোন তথ্য রাখে, কেন রাখে, কত দিন রাখে, আর কে কে তা দেখতে পায়।',
      intro:
        'আপনার কোন তথ্য আমরা রাখি, কেন রাখি, আর কে কে তা দেখতে পায়, সব এখানে লেখা আছে। সহজ কথায়: আপনার বাজার দরজায় পৌঁছে দিতে যতটুকু লাগে ততটুকুই রাখি, আর কখনো কারও কাছে বিক্রি করি না।',
      sections: [
        {
          id: 'what-we-keep',
          heading: 'আমরা যা রাখি',
          blocks: [
            'আপনি নিজে যা দেন, আর অর্ডার করলে যা তৈরি হয়:',
            [
              'আপনার অ্যাকাউন্ট: নাম, ইমেইল, আর যোগ করলে ফোন নম্বর। পাসওয়ার্ড এমনভাবে বদলে রাখা হয় যে আমাদের কেউও তা পড়তে পারে না।',
              'ডেলিভারির ঠিকানা: যে নাম, ফোন নম্বর আর ঠিকানা আপনি সেভ করেন বা অর্ডারের সাথে দেন। অ্যাকাউন্ট ছাড়া অর্ডার করলে চাইলে ইমেইলও দিতে পারেন, সেটি শুধু ওই অর্ডারের খবর পাঠাতে লাগে।',
              'আপনার অর্ডার: কী কিনেছেন, কীভাবে টাকা দিয়েছেন, ডেলিভারির নোট, আর অর্ডারটির কী হলো।',
              'আপনার রিভিউ। রিভিউয়ের সাথে আপনার নাম দেখাই না।',
              'আপনার সাইন ইন: কী ধরনের ব্রাউজার ও ডিভাইস, কখন ব্যবহার হয়েছে, আর নেটওয়ার্ক ঠিকানার একটি অংশ, যাতে কোথায় কোথায় সাইন ইন করা আছে তা আপনি দেখতে পারেন।',
            ],
            'সাইটে কেউ এলে আমাদের সার্ভারে ছোট একটি কারিগরি রেকর্ড থাকে, নেটওয়ার্ক ঠিকানা সহ। সমস্যা খুঁজতে আর অপব্যবহার ঠেকাতে এটি লাগে।',
          ],
        },
        {
          id: 'what-for',
          heading: 'যে কাজে লাগে',
          blocks: [
            [
              'আপনার অর্ডার নেওয়া, প্যাক করা আর পৌঁছে দেওয়া।',
              'টাকা নেওয়া, দরকার হলে ফেরত দেওয়া।',
              'অ্যাকাউন্ট আর অর্ডারের খবর আপনাকে জানানো।',
              'আপনি যোগাযোগ করলে সাহায্য করা।',
              'অ্যাকাউন্ট নিরাপদ রাখা আর প্রতারণা ঠেকানো।',
              'আইন অনুযায়ী বিক্রির হিসাব রাখা।',
            ],
            'আমরা কোনো প্রচারের মেসেজ পাঠাই না। কখনো পাঠাতে চাইলে আগে আপনার অনুমতি নেব।',
          ],
        },
        {
          id: 'who-else',
          heading: 'আর কে দেখতে পায়',
          blocks: [
            'আপনার তথ্য আমরা বিক্রি করি না, বিজ্ঞাপনদাতাদেরও দিই না। দোকান চালাতে যাঁরা সাহায্য করেন, তাঁরা শুধু নিজের কাজের জন্য যতটুকু লাগে ততটুকু পান:',
            [
              'রাইডার ও ডেলিভারি পার্টনার পান নাম, ফোন নম্বর, ঠিকানা, ডেলিভারির নোট, আর কত টাকা নিতে হবে।',
              'অনলাইনে টাকা দিলে SSLCommerz পায় আপনার নাম, ইমেইল, ফোন নম্বর, ঠিকানা আর টাকার পরিমাণ। কার্ড বা ওয়ালেটের তথ্য আপনি তাদের পাতায় লেখেন, তাই আপনার পুরো কার্ড নম্বর বা পিন আমরা কখনো দেখি না।',
              'Brevo আমাদের ইমেইল পাঠায়, তাই আপনার ইমেইল ঠিকানা আর ইমেইলের লেখা তাদের হাত দিয়ে যায়।',
              'Cloudflare আপনার আর দোকানের মধ্যে তথ্য আনা-নেওয়া করে, সাইট নিরাপদ রাখে, আর কুকি ছাড়াই কতবার পাতা দেখা হলো তা গোনে।',
              'যে প্রতিষ্ঠানের সার্ভারে দোকানটি চলে, সেখানে দোকানের তথ্য জমা থাকে।',
            ],
            'এদের কয়েকটি প্রতিষ্ঠান আর আমাদের সার্ভার বাংলাদেশের বাইরে। বাংলাদেশের আইনে দিতে বাধ্য হলেও আমরা তথ্য দিই।',
          ],
        },
        {
          id: 'cookies',
          heading: 'কুকি',
          blocks: [
            'কুকি হলো ছোট একটি নোট, যা কোনো সাইটের জন্য আপনার ব্রাউজার রেখে দেয়। দোকান চালাতে যেগুলো লাগে আমরা শুধু সেগুলোই ব্যবহার করি, বিজ্ঞাপনের জন্য একটিও না:',
            [
              'আপনার সাইন ইন, যাতে প্রতি পাতায় আবার সাইন ইন করতে না হয়।',
              'সাইন ইন না করে কেনাকাটা করলে আপনার কার্ট, ৩০ দিন।',
              'অ্যাকাউন্ট ছাড়া অর্ডার করলে: ডেলিভারির যে তথ্য লিখেছেন, সর্বোচ্চ ২ ঘণ্টা; আর শেষ অর্ডারের নম্বর ও ফোন নম্বর, ৩০ দিন, যাতে অর্ডার কোথায় আছে তা দেখতে পারেন।',
              'এই ব্রাউজারের একটি নম্বর, সর্বোচ্চ ৪০০ দিন, যাতে আপনার ডিভাইসের তালিকা ঠিক থাকে।',
              'আপনি যে ভাষায় পড়ছেন।',
            ],
          ],
        },
        {
          id: 'how-long',
          heading: 'কত দিন রাখি',
          blocks: [
            [
              'অ্যাকাউন্ট, ঠিকানা আর রিভিউ: যত দিন আপনার অ্যাকাউন্ট আছে।',
              'অর্ডার ও পেমেন্ট: অন্তত ৬ বছর, কারণ অনলাইন দোকানকে বিক্রির হিসাব রাখতে হয়।',
              'সাইন ইনের রেকর্ড: সেই সাইন ইনের মেয়াদ পুরোপুরি শেষ হওয়া পর্যন্ত।',
              'ব্যাকআপে থাকা কপি: মূল তথ্য মুছে যাওয়ার পর সর্বোচ্চ ৬০ দিন।',
            ],
          ],
        },
        {
          id: 'safety',
          heading: 'কীভাবে নিরাপদ রাখি',
          blocks: [
            'আপনার ফোন আর দোকানের মধ্যে সব তথ্য এনক্রিপ্ট হয়ে যায়। আমাদের কর্মীরা শুধু নিজের কাজের জন্য যা দরকার তা-ই দেখেন, আর তাঁরা কিছু বদলালে তার রেকর্ড থাকে।',
            'কোনো কারণে আপনার তথ্য ঝুঁকিতে পড়লে কী হয়েছে আর আপনার কী করা উচিত, আমরা নিজেরাই জানাব।',
          ],
        },
        {
          id: 'your-choices',
          heading: 'আপনি যা করতে পারেন',
          blocks: [
            'ঠিকানা আর পাসওয়ার্ড যেকোনো সময় নিজের অ্যাকাউন্ট থেকে বদলাতে পারেন। কোন কোন ডিভাইসে সাইন ইন করা আছে তা দেখতে পারেন, যেকোনোটি থেকে সাইন আউটও করতে পারেন।',
            { to: 'account', text: 'আমার অ্যাকাউন্ট খুলুন' },
            { to: 'security', text: 'আমার ডিভাইসগুলো দেখুন' },
            'আপনার কী তথ্য রেখেছি তার কপি চাইতে পারেন, নাম বা অন্য কিছু ভুল থাকলে ঠিক করতে বলতে পারেন, অ্যাকাউন্ট মুছে ফেলতেও বলতে পারেন। ৩০ দিনের মধ্যে উত্তর দেব। আগে করা অর্ডারের হিসাব আইন যত দিন চায় তত দিন থাকবে।',
            { to: 'contact', text: 'আপনার তথ্য নিয়ে যোগাযোগ করুন' },
          ],
        },
        {
          id: 'children',
          heading: 'শিশুদের জন্য',
          blocks: [
            'দোকানটি প্রাপ্তবয়স্কদের জন্য। বয়স ১৮ বছরের কম হলে মা-বাবা বা অভিভাবকের সাথে মিলে অর্ডার করুন।',
          ],
        },
        {
          id: 'changes',
          heading: 'এই পাতা বদলালে',
          blocks: [
            'উপরের তারিখটিও বদলাবে। আগে দেওয়া তথ্যের ওপর প্রভাব পড়ে এমন কিছু বদলালে আপনাকে ইমেইল করে জানাব।',
          ],
        },
      ],
    },
  },
};
