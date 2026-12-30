import type { StorefrontLocale } from '../../i18n/messages';

/** The contact page's words, kept out of the browser's label files like the policies are. */
export const CONTACT_COPY = {
  en: {
    title: 'Contact us',
    description: 'How to reach Barakah Bazaar about an order, a return, a payment or a complaint.',
    intro: 'About an order, a product or your account, we are here to help.',
    reach: 'How to reach us',
    phone: 'Phone',
    whatsApp: 'WhatsApp',
    email: 'Email',
    hours: 'When we answer',
    address: 'Address',
    notYet:
      'We are getting the shop ready. Our phone number and email address will be here before we open.',
    quick: 'You can do this yourself, right away',
    track: { title: 'See where your order is', body: 'Every step, from placed to your door.' },
    cancel: {
      title: 'Cancel an order',
      body: 'Free of charge, until we start packing it.',
    },
    refund: {
      title: 'Return something',
      body: 'What you can send back, and how your money comes back.',
    },
    complaint: 'If something went wrong',
    complaintIntro: 'So that we can put it right quickly, please tell us:',
    complaintList: [
      'Your order number. It starts with BB and is in your email and on your orders page.',
      'What happened, and to which product.',
      'A photo, if something is damaged or not what you ordered.',
    ],
    complaintAnswer:
      'We record every complaint and answer with a solution within 72 hours. You can also take it to the Directorate of National Consumer Rights Protection at any time.',
    business: 'Business details',
    legalName: 'Registered name',
    tradeLicence: 'Trade licence',
    dbid: 'Digital business ID (DBID)',
  },
  bn: {
    title: 'যোগাযোগ',
    description: 'অর্ডার, পণ্য ফেরত, পেমেন্ট বা অভিযোগ নিয়ে বারাকাহ বাজারের সাথে যোগাযোগের উপায়।',
    intro: 'অর্ডার, পণ্য বা অ্যাকাউন্ট, যা নিয়েই দরকার হোক, আমরা পাশে আছি।',
    reach: 'আমাদের যেভাবে পাবেন',
    phone: 'ফোন',
    whatsApp: 'WhatsApp',
    email: 'ইমেইল',
    hours: 'যখন আমাদের পাবেন',
    address: 'ঠিকানা',
    notYet: 'দোকান সাজানোর কাজ চলছে। চালু হওয়ার আগেই আমাদের ফোন নম্বর আর ইমেইল ঠিকানা এখানে থাকবে।',
    quick: 'এগুলো এখনই নিজে করতে পারেন',
    track: { title: 'অর্ডার কোথায় আছে দেখুন', body: 'অর্ডার করা থেকে দরজায় পৌঁছানো, প্রতিটি ধাপ।' },
    cancel: {
      title: 'অর্ডার বাতিল করুন',
      body: 'প্যাকিং শুরু হওয়ার আগ পর্যন্ত, কোনো খরচ ছাড়াই।',
    },
    refund: {
      title: 'পণ্য ফেরত দিন',
      body: 'কোন পণ্য ফেরত দেওয়া যায়, আর টাকা কীভাবে ফেরত পাবেন।',
    },
    complaint: 'কোনো সমস্যা হলে',
    complaintIntro: 'তাড়াতাড়ি ঠিক করে দিতে পারি যেন, এগুলো জানাবেন:',
    complaintList: [
      'আপনার অর্ডার নম্বর। এটি BB দিয়ে শুরু, আপনার ইমেইলে আর অর্ডারের পাতায় আছে।',
      'কী হয়েছে, আর কোন পণ্যে।',
      'পণ্য ভাঙা, নষ্ট বা ভুল হলে একটি ছবি।',
    ],
    complaintAnswer:
      'প্রতিটি অভিযোগ লিখে রাখি আর ৭২ ঘণ্টার মধ্যে সমাধান জানাই। চাইলে যেকোনো সময় জাতীয় ভোক্তা অধিকার সংরক্ষণ অধিদপ্তরেও অভিযোগ করতে পারেন।',
    business: 'ব্যবসার তথ্য',
    legalName: 'নিবন্ধিত নাম',
    tradeLicence: 'ট্রেড লাইসেন্স',
    dbid: 'ডিজিটাল বিজনেস আইডি (DBID)',
  },
} as const satisfies Record<StorefrontLocale, unknown>;

export type ContactCopy = (typeof CONTACT_COPY)[StorefrontLocale];
