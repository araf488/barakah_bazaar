# Wishlist module

**Status:** implemented. Products a signed-in customer saved for later.

## Owned tables

- `wishlist_items` (one row per customer and product; both sides cascade)

## Routes

| Route                    | Answer                                        |
| ------------------------ | --------------------------------------------- |
| `GET /wishlist`          | saved products, newest first, with live price |
| `GET /wishlist/:slug`    | `{ saved }`                                   |
| `PUT /wishlist/:slug`    | saves it; repeating changes nothing           |
| `DELETE /wishlist/:slug` | removes it; repeating changes nothing         |

A list holds at most 100 products. A product taken off sale is left out of the list and comes back
with it. Prices are never stored here.
