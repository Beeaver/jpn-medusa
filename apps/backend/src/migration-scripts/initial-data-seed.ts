import { MedusaContainer } from "@medusajs/framework";
import {
  ContainerRegistrationKeys,
  ModuleRegistrationName,
  Modules,
} from "@medusajs/framework/utils";
import {
  createApiKeysWorkflow,
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  createShippingOptionsWorkflow,
  createStockLocationsWorkflow,
  createStoresWorkflow,
  createTaxRegionsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
} from "@medusajs/medusa/core-flows";

/**
 * Store setup for Jersey Pasal Nepal. Runs once, on the first `medusa db:migrate`.
 *
 * - One region, Nepal, priced in NPR with tax-inclusive prices (as today)
 * - Payment: cash on delivery / pay at store (manual) and eSewa
 * - Stock locations: Newroad (Kathmandu) and Pokhara
 * - Shipping: Inside Valley NPR 150, Outside Valley NPR 250, store pickup free
 *
 * Products, categories, collections and customers come from the Saleor import,
 * not from this seed.
 */
export default async function initial_data_seed({
  container,
}: {
  container: MedusaContainer;
}) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);
  const link = container.resolve(ContainerRegistrationKeys.LINK);
  const query = container.resolve(ContainerRegistrationKeys.QUERY);
  const fulfillmentModuleService = container.resolve(
    ModuleRegistrationName.FULFILLMENT
  );

  logger.info("Seeding Jersey Pasal Nepal store...");

  const {
    result: [webChannel],
  } = await createSalesChannelsWorkflow(container).run({
    input: {
      salesChannelsData: [
        {
          name: "Jersey Pasal Nepal Web",
          description: "jerseypasalnepal.com storefront",
        },
      ],
    },
  });

  const {
    result: [publishableApiKey],
  } = await createApiKeysWorkflow(container).run({
    input: {
      api_keys: [
        {
          title: "Storefront",
          type: "publishable",
          created_by: "",
        },
      ],
    },
  });

  // Lets docker-compose hand the storefront a known key before the first boot.
  const publishableKeyToken = process.env.MEDUSA_PUBLISHABLE_KEY;
  if (publishableKeyToken) {
    const pgConnection = container.resolve(
      ContainerRegistrationKeys.PG_CONNECTION
    );
    const redacted = `${publishableKeyToken.slice(0, 6)}***${publishableKeyToken.slice(-3)}`;

    await pgConnection.raw(
      `UPDATE api_key SET token = ?, redacted = ? WHERE id = ? AND type = 'publishable'`,
      [publishableKeyToken, redacted, publishableApiKey.id]
    );
    logger.info("Publishable API key set from MEDUSA_PUBLISHABLE_KEY");
  }

  await linkSalesChannelsToApiKeyWorkflow(container).run({
    input: { id: publishableApiKey.id, add: [webChannel.id] },
  });

  await createStoresWorkflow(container).run({
    input: {
      stores: [
        {
          name: "Jersey Pasal Nepal",
          supported_currencies: [
            { currency_code: "npr", is_default: true, is_tax_inclusive: true },
          ],
          default_sales_channel_id: webChannel.id,
        },
      ],
    },
  });

  const {
    result: [region],
  } = await createRegionsWorkflow(container).run({
    input: {
      regions: [
        {
          name: "Nepal",
          currency_code: "npr",
          countries: ["np"],
          is_tax_inclusive: true,
          payment_providers: ["pp_system_default", "pp_esewa_esewa"],
        },
      ],
    },
  });

  // No default rate yet: prices already include VAT. Add 13% here once the
  // business confirms VAT should be shown on invoices.
  await createTaxRegionsWorkflow(container).run({
    input: [{ country_code: "np", provider_id: "tp_system" }],
  });

  const {
    result: [kathmandu, pokhara],
  } = await createStockLocationsWorkflow(container).run({
    input: {
      locations: [
        {
          name: "Newroad, Kathmandu",
          address: {
            address_1: "Newroad Complex, Newroad",
            city: "Kathmandu",
            country_code: "NP",
          },
        },
        {
          name: "Pokhara",
          address: {
            address_1: "Pokhara 4, Gairapatan",
            city: "Pokhara",
            country_code: "NP",
          },
        },
      ],
    },
  });

  for (const location of [kathmandu, pokhara]) {
    await link.create({
      [Modules.STOCK_LOCATION]: { stock_location_id: location.id },
      [Modules.FULFILLMENT]: { fulfillment_provider_id: "manual_manual" },
    });
    await linkSalesChannelsToStockLocationWorkflow(container).run({
      input: { id: location.id, add: [webChannel.id] },
    });
  }

  // Created by a core migration.
  const { data: shippingProfiles } = await query.graph({
    entity: "shipping_profile",
    fields: ["id"],
  });
  const shippingProfileId = shippingProfiles[0].id;

  const delivery = await fulfillmentModuleService.createFulfillmentSets({
    name: "Delivery from Kathmandu",
    type: "shipping",
    service_zones: [
      { name: "Nepal", geo_zones: [{ country_code: "np", type: "country" }] },
    ],
  });
  const pickupKathmandu = await fulfillmentModuleService.createFulfillmentSets({
    name: "Pickup at Newroad, Kathmandu",
    type: "pickup",
    service_zones: [
      {
        name: "Newroad store",
        geo_zones: [{ country_code: "np", type: "country" }],
      },
    ],
  });
  const pickupPokhara = await fulfillmentModuleService.createFulfillmentSets({
    name: "Pickup at Pokhara",
    type: "pickup",
    service_zones: [
      {
        name: "Pokhara store",
        geo_zones: [{ country_code: "np", type: "country" }],
      },
    ],
  });

  for (const [location, set] of [
    [kathmandu, delivery],
    [kathmandu, pickupKathmandu],
    [pokhara, pickupPokhara],
  ] as const) {
    await link.create({
      [Modules.STOCK_LOCATION]: { stock_location_id: location.id },
      [Modules.FULFILLMENT]: { fulfillment_set_id: set.id },
    });
  }

  const storeRules = [
    { attribute: "enabled_in_store", value: "true", operator: "eq" as const },
    { attribute: "is_return", value: "false", operator: "eq" as const },
  ];

  const option = (
    name: string,
    code: string,
    description: string,
    serviceZoneId: string,
    amount: number
  ) => ({
    name,
    price_type: "flat" as const,
    provider_id: "manual_manual",
    service_zone_id: serviceZoneId,
    shipping_profile_id: shippingProfileId,
    type: { label: name, description, code },
    prices: [
      { currency_code: "npr", amount },
      { region_id: region.id, amount },
    ],
    rules: storeRules,
  });

  await createShippingOptionsWorkflow(container).run({
    input: [
      option(
        "Inside Valley",
        "inside-valley",
        "Kathmandu, Lalitpur and Bhaktapur",
        delivery.service_zones[0].id,
        150
      ),
      option(
        "Outside Valley",
        "outside-valley",
        "Delivery anywhere else in Nepal",
        delivery.service_zones[0].id,
        250
      ),
      option(
        "Pickup at Newroad, Kathmandu",
        "pickup-kathmandu",
        "Collect from Newroad Complex, Kathmandu",
        pickupKathmandu.service_zones[0].id,
        0
      ),
      option(
        "Pickup at Pokhara",
        "pickup-pokhara",
        "Collect from Pokhara 4, Gairapatan",
        pickupPokhara.service_zones[0].id,
        0
      ),
    ],
  });

  logger.info("Finished seeding Jersey Pasal Nepal store.");
}
