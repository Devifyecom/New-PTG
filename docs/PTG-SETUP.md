# PrintToGift setup

## 1. Products
Create four Shopify products (tee, blanket, hoodie, towel) with options named **Color** and (where relevant) **Size**.
Then pick them in *Theme settings → PrintToGift studio*. Prices, colours, sizes and sold-out states come from the variants.

## 2. Photo + print-file storage (required to take real orders)
A theme cannot store customer files. Point `Upload endpoint URL` at a service that accepts:

    POST multipart/form-data  fields: file, kind (photo|artwork|preview|config), design_id
    200 JSON                  { "url": "https://..." }   (public or signed, https only)

The host must send CORS headers allowing your storefront origin (needed to reload saved photos). Suggested: Supabase Storage via an edge function.
Per cart line the theme stores hidden properties: `_photo_1.._photo_5`, `_artwork` (print PNG), `_preview`, `_config` (JSON with zoom/offset/text/colour), `_adjust`, `_design_id`, `_gift_no`, `_bundle`.
Until an endpoint is set, customers cannot add to bag (unless "testing only" is ticked, which yields orders with no print files).

**Deployed:** Supabase function `ptg-upload` (project "Backend dashboard") writing to the public bucket `ptg-uploads`; the URL is already set in theme settings. It checks file kind, size and magic bytes, and only accepts design ids like `ptg-xxxx-xxxx`. To restrict it to your store, set the function secret `PTG_ALLOWED_ORIGINS` (comma-separated, e.g. `https://yourstore.com,https://yourstore.myshopify.com`). There is no rate limiting yet.

## 3. Bundle discounts (required to actually charge them)
The studio only *displays* 15/25/35% off for 3/6/10 gifts. Create matching Shopify **automatic discounts** (percentage off the four keepsake products, minimum quantity 3 / 6 / 10) so checkout agrees with the displayed total.
Free express shipping: configure a free-shipping rate above the threshold in Shipping settings.

## 4. Fonts
Playfair Display, Plus Jakarta Sans, Cinzel and Cinzel Decorative load from Google Fonts in `sections/ptg-header.liquid`.

## 5. Real product photos and background remover (studio)
- **Real Product Photos tab:** shows the first 8 Shopify photos of the selected keepsake (the selected colour's variant photo first). Nothing to configure; add or reorder photos on the product in Shopify.
- **Remove Background button:** hidden until you set *Background remover endpoint URL* (Theme settings → PrintToGift studio). Source for the endpoint is `supabase/functions/ptg-removebg/index.ts`, a proxy to remove.bg:

      supabase functions deploy ptg-removebg --no-verify-jwt
      supabase secrets set REMOVE_BG_API_KEY=... PTG_ALLOWED_ORIGINS=https://printtogift.com,https://<store>.myshopify.com

  Then paste `https://<project>.supabase.co/functions/v1/ptg-removebg` into the theme setting. Every use spends remove.bg credits and sends the customer's photo to remove.bg, so mention it in your privacy policy. With *Remove backgrounds automatically on upload* ticked (default), every new photo is cut out right after it uploads, using one credit per photo; customers can untick it in the studio (remembered on their device) or press Restore Original. The original photo is kept if removal fails. Customers can restore the original photo after removing the background. The function limits files to 10 MB and checks image type; it has no rate limiting, so watch credit use.

## Known limits
- Mockups are drawn vector shapes, not photography; upload product photos if you want realistic ones.
- Reviews are demonstration content.
- Not yet tested on a live Shopify store or real browser (only a Node/jsdom smoke test).
