// Stock checking for shopify.
const { sleep } = require('../util');
const { fetchJson } = require('../http');
const { findBestShopifyMatch, isFrenchTitle } = require('../matching');

async function fetchShopifyStore(baseUrl, query, gameName, currencySymbol = '$', country = 'CA', currency = 'CAD') {
    let hadSuccessfulResponse = false;
    const countryParam = country ? `&country=${encodeURIComponent(country)}` : '';
    const customHeaders = {};
    if (country && currency) {
        customHeaders['Cookie'] = `localization=${country}; cart_currency=${currency}`;
    }

    const suggestUrl = `${baseUrl}/search/suggest.json?q=${encodeURIComponent(query)}&resources[type]=product${countryParam}`;
    const suggestRes = await fetchJson(suggestUrl, 0, customHeaders);
    
    if (suggestRes !== null) {
        hadSuccessfulResponse = true;
        if (suggestRes?.resources?.results?.products?.length > 0) {
            const match = findBestShopifyMatch(suggestRes.resources.results.products, gameName);
            if (match) {
                let priceVal = match.price;
                if (baseUrl.includes('zatu.com') && match.handle) {
                    try {
                        await sleep(350);
                        const prodData = await fetchJson(`${baseUrl}/products/${match.handle}.json`, 0, customHeaders);
                        if (prodData?.product?.variants?.[0]?.price) {
                            priceVal = prodData.product.variants[0].price;
                        }
                    } catch (_) {}
                }
                let price = priceVal ? (String(priceVal).startsWith(currencySymbol) ? String(priceVal) : `${currencySymbol}${priceVal}`) : null;
                const available = match.available ?? false;
                return {
                    available,
                    price,
                    url: `${baseUrl}${match.url}`,
                    ...(isFrenchTitle(match.title) ? { french: true } : {})
                };
            }
        }
    }

    if (!hadSuccessfulResponse) {
        throw new Error(`Shopify fetch failed or timed out for ${baseUrl}`);
    }

    return { available: false, price: null, url: null };
}

module.exports = { fetchShopifyStore };
