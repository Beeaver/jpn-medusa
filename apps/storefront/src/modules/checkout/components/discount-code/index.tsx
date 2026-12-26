"use client"

import { useActionForm } from "@lib/hooks/use-action-form"
import ActionForm from "@modules/common/components/action-form"
import Input from "@modules/common/components/input"
import { Badge, Heading, Label, Text } from "@modules/common/components/ui"
import { LoadingSpinner } from "@xsite/common/client"
import React from "react"

import { OFFLINE_ERROR } from "@lib/constants"
import { applyPromotions } from "@lib/data/cart"
import { convertToLocale } from "@lib/util/money"
import { HttpTypes } from "@medusajs/types"
import Trash from "@modules/common/icons/trash"
import ErrorMessage from "../error-message"
import { SubmitButton } from "../submit-button"

type DiscountCodeProps = {
  cart: HttpTypes.StoreCart
}

const DiscountCode: React.FC<DiscountCodeProps> = ({ cart }) => {
  const [isOpen, setIsOpen] = React.useState(false)
  const [removing, setRemoving] = React.useState<string>()
  const [removeError, setRemoveError] = React.useState<string>()

  const { promotions = [] } = cart
  const codes = promotions.flatMap(({ code }) => code ?? [])

  const { state, offlineError, form } = useActionForm(
    async (previous: { error?: string; applied: number }, data: FormData) => {
      const code = String(data.get("code")).trim()
      const { error } = await applyPromotions([...codes, code])
      return { error, applied: previous.applied + (error ? 0 : 1) }
    },
    { applied: 0 }
  )

  const removePromotionCode = async (code: string) => {
    setRemoving(code)
    setRemoveError(undefined)
    const { error } = await applyPromotions(
      codes.filter((other) => other !== code)
    ).catch(() => ({
      error: OFFLINE_ERROR,
    }))
    setRemoveError(error)
    setRemoving(undefined)
  }

  return (
    <div className="w-full bg-white flex flex-col">
      <div className="txt-medium">
        <ActionForm form={form} className="w-full mb-5">
          <Label className="flex gap-x-1 my-2 items-center">
            <button
              onClick={() => setIsOpen(!isOpen)}
              type="button"
              className="txt-medium text-ui-fg-interactive hover:text-ui-fg-interactive-hover"
              data-testid="add-discount-button"
            >
              Add Promotion Code(s)
            </button>

            {/* <Tooltip content="You can add multiple promotion codes">
              <InformationCircleSolid color="var(--fg-muted)" />
            </Tooltip> */}
          </Label>

          {isOpen && (
            <>
              <div className="flex w-full gap-x-2">
                <Input
                  // Empties the field once a code is added.
                  key={state.applied}
                  label="Code"
                  name="code"
                  required
                  data-testid="discount-input"
                />
                <SubmitButton
                  variant="secondary"
                  className="h-11 shrink-0"
                  pendingText="Applying…"
                  data-testid="discount-apply-button"
                >
                  Apply
                </SubmitButton>
              </div>

              <ErrorMessage
                error={offlineError ?? state.error}
                data-testid="discount-error-message"
              />
            </>
          )}
        </ActionForm>

        {promotions.length > 0 && (
          <div className="w-full flex items-center">
            <div className="flex flex-col w-full">
              <Heading className="txt-medium mb-2">
                Promotion(s) applied:
              </Heading>

              {promotions.map((promotion) => {
                return (
                  <div
                    key={promotion.id}
                    className="flex items-center justify-between w-full max-w-full mb-2"
                    data-testid="discount-row"
                  >
                    <Text className="flex gap-x-1 items-baseline txt-small-plus w-4/5 pr-1">
                      <span className="truncate" data-testid="discount-code">
                        <Badge
                          color={promotion.is_automatic ? "green" : "grey"}
                        >
                          {promotion.code}
                        </Badge>{" "}
                        (
                        {promotion.application_method?.value !== undefined &&
                          promotion.application_method.currency_code !==
                            undefined && (
                            <>
                              {promotion.application_method.type ===
                              "percentage"
                                ? `${promotion.application_method.value}%`
                                : convertToLocale({
                                    amount: +promotion.application_method.value,
                                    currency_code:
                                      promotion.application_method
                                        .currency_code,
                                  })}
                            </>
                          )}
                        )
                        {/* {promotion.is_automatic && (
                          <Tooltip content="This promotion is automatically applied">
                            <InformationCircleSolid className="inline text-zinc-400" />
                          </Tooltip>
                        )} */}
                      </span>
                    </Text>
                    {!promotion.is_automatic && (
                      <button
                        className="flex items-center"
                        disabled={!!removing}
                        onClick={() => {
                          if (!promotion.code) {
                            return
                          }

                          removePromotionCode(promotion.code)
                        }}
                        data-testid="remove-discount-button"
                      >
                        {removing === promotion.code ? (
                          <span>
                            <LoadingSpinner />
                            Removing…
                          </span>
                        ) : (
                          <>
                            <Trash size={14} />
                            <span className="sr-only">
                              Remove discount code from order
                            </span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                )
              })}
              <ErrorMessage error={removeError} />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default DiscountCode
