import { ROUTES } from '../routes';
import type { Policy } from './types';

/**
 * Cancelling, returns and refunds. A customer may cancel until packing starts
 * (`CUSTOMER_CANCELLABLE` in the API); online refunds go back through the payment company.
 */
export const REFUND_POLICY: Policy = {
  path: ROUTES.refunds,
  updatedOn: '2026-12-30',
  text: {
    en: {
      title: 'Returns and refunds',
      description:
        'How to cancel an order, return something, and get your money back from Barakah Bazaar.',
      intro:
        'If something is wrong with your order, we put it right. This page says how, and how long it takes.',
      sections: [
        {
          id: 'cancelling',
          heading: 'Cancelling an order',
          blocks: [
            'You can cancel an order yourself, free of charge, until we start packing it. Open the order and choose “Cancel this order”.',
            { to: 'orders', text: 'Open my orders' },
            'After that, contact us. If the order has not left yet, we will stop it.',
          ],
        },
        {
          id: 'at-the-door',
          heading: 'When it arrives',
          blocks: [
            'Check your order while the rider is there. If something is broken, spoiled or not what you ordered, hand it back then, and you will not pay for it.',
          ],
        },
        {
          id: 'something-wrong',
          heading: 'If you find a problem later',
          blocks: [
            'Tell us if something was damaged, spoiled, past its expiry date, missing, or not what you ordered:',
            [
              'Fresh, chilled and frozen food: within 24 hours of delivery.',
              'Everything else: within 3 days of delivery.',
            ],
            'Send us the order number and, if you can, a photo. We replace the item or give your money back, whichever you prefer. If it has sold out, you get your money back. Collecting it costs you nothing.',
          ],
        },
        {
          id: 'change-of-mind',
          heading: 'If you change your mind',
          blocks: [
            'You can return a product within 3 days of delivery if it is unopened and the pack and seal are as they came. You pay for the collection, and the delivery charge does not come back.',
            'To keep food safe for everyone, we cannot take these back just because you changed your mind:',
            [
              'Fresh, chilled and frozen food.',
              'Food weighed out for you.',
              'Anything opened, and care products with a broken seal.',
            ],
          ],
        },
        {
          id: 'cannot-supply',
          heading: 'If we cannot send what you paid for',
          blocks: [
            'We tell you within 48 hours, and start giving back the full amount within 72 hours after that.',
          ],
        },
        {
          id: 'getting-money-back',
          heading: 'How your money comes back',
          blocks: [
            [
              'If you paid online, it goes back to the same card or account. Your bank or wallet can take several days to show it.',
              'If you paid in cash, our rider brings it back in cash, or we send it another way that suits you.',
            ],
            'We start a refund within 72 hours of agreeing to it, and email you once the money has been sent. If the whole order comes back because of our mistake, so does the delivery charge.',
          ],
        },
        {
          id: 'help',
          heading: 'Need help?',
          blocks: [
            'Contact us with your order number. We answer every complaint with a solution within 72 hours.',
            { to: 'contact', text: 'Contact us' },
          ],
        },
      ],
    },
    bn: {
      title: 'পণ্য ও টাকা ফেরত',
      description: 'বারাকাহ বাজারে অর্ডার বাতিল করা, পণ্য ফেরত দেওয়া আর টাকা ফেরত পাওয়ার নিয়ম।',
      intro:
        'আপনার অর্ডারে কোনো সমস্যা হলে ঠিক করে দেওয়ার দায়িত্ব আমাদের। কীভাবে করি আর কত সময় লাগে, এই পাতায় তা লেখা আছে।',
      sections: [
        {
          id: 'cancelling',
          heading: 'অর্ডার বাতিল করা',
          blocks: [
            'প্যাকিং শুরু হওয়ার আগ পর্যন্ত আপনি নিজেই অর্ডার বাতিল করতে পারেন, কোনো খরচ নেই। অর্ডারটি খুলে “অর্ডারটি বাতিল করুন” চাপুন।',
            { to: 'orders', text: 'আমার অর্ডারগুলো দেখুন' },
            'এরপর বাতিল করতে চাইলে আমাদের সাথে যোগাযোগ করুন। অর্ডার তখনো রওনা না হলে আমরা থামিয়ে দেব।',
          ],
        },
        {
          id: 'at-the-door',
          heading: 'অর্ডার হাতে পেলে',
          blocks: [
            'রাইডার থাকতেই অর্ডারটি দেখে নিন। কিছু ভাঙা, নষ্ট বা ভুল হলে তখনই ফেরত দিন, সেটির দাম দিতে হবে না।',
          ],
        },
        {
          id: 'something-wrong',
          heading: 'পরে কোনো সমস্যা দেখলে',
          blocks: [
            'পণ্য ভাঙা, নষ্ট, মেয়াদ পার হওয়া, কম বা ভুল হলে আমাদের জানান:',
            [
              'তাজা, ঠান্ডা আর ফ্রোজেন খাবার: হাতে পাওয়ার ২৪ ঘণ্টার মধ্যে।',
              'বাকি সব পণ্য: হাতে পাওয়ার ৩ দিনের মধ্যে।',
            ],
            'অর্ডার নম্বর দিন, পারলে একটি ছবিও পাঠান। বদলে নতুন পণ্য নেবেন, না টাকা ফেরত নেবেন, সেটি আপনার ইচ্ছা। পণ্যটি শেষ হয়ে গেলে টাকা ফেরত দেব। পণ্য ফেরত আনতে আপনার কোনো খরচ নেই।',
          ],
        },
        {
          id: 'change-of-mind',
          heading: 'মত বদলালে',
          blocks: [
            'হাতে পাওয়ার ৩ দিনের মধ্যে পণ্য ফেরত দিতে পারেন, যদি না খুলে থাকেন আর প্যাকেট ও সিল আগের মতোই থাকে। তখন ফেরত আনার খরচ আপনার, আর ডেলিভারি চার্জ ফেরত হয় না।',
            'সবার খাবার নিরাপদ রাখতে, শুধু মত বদলানোর কারণে এগুলো ফেরত নিতে পারি না:',
            [
              'তাজা, ঠান্ডা আর ফ্রোজেন খাবার।',
              'আপনার জন্য ওজন করে দেওয়া খাবার।',
              'খোলা যেকোনো পণ্য, আর সিল ভাঙা যত্নের পণ্য।',
            ],
          ],
        },
        {
          id: 'cannot-supply',
          heading: 'টাকা নিয়ে পণ্য পাঠাতে না পারলে',
          blocks: [
            '৪৮ ঘণ্টার মধ্যে আপনাকে জানাব, আর তার পরের ৭২ ঘণ্টার মধ্যে পুরো টাকা ফেরত দেওয়া শুরু করব।',
          ],
        },
        {
          id: 'getting-money-back',
          heading: 'টাকা যেভাবে ফেরত পাবেন',
          blocks: [
            [
              'অনলাইনে দিয়ে থাকলে একই কার্ড বা অ্যাকাউন্টে ফেরত যায়। ব্যাংক বা ওয়ালেটে দেখা যেতে কয়েক দিন লাগতে পারে।',
              'নগদে দিয়ে থাকলে রাইডার নগদেই ফেরত দিয়ে আসবেন, অথবা আপনার সুবিধামতো অন্যভাবে পাঠাব।',
            ],
            'টাকা ফেরতের সিদ্ধান্ত হওয়ার ৭২ ঘণ্টার মধ্যে আমরা কাজ শুরু করি, আর টাকা পাঠানো হয়ে গেলে ইমেইলে জানাই। আমাদের ভুলে পুরো অর্ডার ফেরত এলে ডেলিভারি চার্জও ফেরত পাবেন।',
          ],
        },
        {
          id: 'help',
          heading: 'সাহায্য লাগলে',
          blocks: [
            'অর্ডার নম্বর সহ আমাদের জানান। প্রতিটি অভিযোগের সমাধান ৭২ ঘণ্টার মধ্যে জানাই।',
            { to: 'contact', text: 'যোগাযোগ করুন' },
          ],
        },
      ],
    },
  },
};
