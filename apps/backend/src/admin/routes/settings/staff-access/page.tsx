import { defineRouteConfig } from "@medusajs/admin-sdk"
import {
  Badge,
  Button,
  Checkbox,
  Container,
  Drawer,
  Heading,
  Input,
  Label,
  RadioGroup,
  Table,
  Text,
  toast,
} from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { adminFetch, Channel, StaffMember } from "../../../lib/staff-access"

const STATUS = {
  active: null,
  invited: "Invited",
  not_invited: "Not invited yet",
} as const

const StaffAccessPage = () => {
  const [editing, setEditing] = useState<StaffMember | "new" | null>(null)

  const staff = useQuery({
    queryKey: ["staff-access", "list"],
    queryFn: () => adminFetch<{ staff: StaffMember[] }>("staff-access"),
    retry: false,
  })
  const channels = useQuery({
    queryKey: ["staff-access", "channels"],
    queryFn: () =>
      adminFetch<{ sales_channels: Channel[] }>(
        "sales-channels?limit=200&fields=id,name&order=name"
      ),
  })
  const channelList = channels.data?.sales_channels ?? []
  const error = staff.error ?? channels.error

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between gap-4 px-6 py-4">
        <div>
          <Heading>Staff access</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Limited staff see and manage orders of their own channels only. They
            can view products and the rest of the store, but not change them.
          </Text>
        </div>
        {staff.data && (
          <Button
            size="small"
            variant="secondary"
            onClick={() => setEditing("new")}
          >
            Add by email
          </Button>
        )}
      </div>

      {error ? (
        <Text size="small" className="px-6 py-4">
          {error.message}
        </Text>
      ) : !staff.data || !channels.data ? (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          Loading…
        </Text>
      ) : (
        <Table>
          <Table.Header>
            <Table.Row>
              <Table.HeaderCell>Staff member</Table.HeaderCell>
              <Table.HeaderCell>Orders they can see</Table.HeaderCell>
              <Table.HeaderCell />
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {staff.data.staff.map((member) => (
              <Table.Row key={member.email}>
                <Table.Cell>
                  <div className="flex items-center gap-2 py-2">
                    <span>
                      {member.name && (
                        <span className="text-ui-fg-base block">
                          {member.name}
                        </span>
                      )}
                      {member.email}
                    </span>
                    {STATUS[member.status] && (
                      <Badge size="2xsmall">{STATUS[member.status]}</Badge>
                    )}
                  </div>
                </Table.Cell>
                <Table.Cell>
                  <AccessBadges member={member} channels={channelList} />
                </Table.Cell>
                <Table.Cell className="text-right">
                  <Button
                    size="small"
                    variant="transparent"
                    aria-label={`Change access of ${member.email}`}
                    onClick={() => setEditing(member)}
                  >
                    Change
                  </Button>
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      )}

      <Drawer
        open={!!editing}
        onOpenChange={(open) => !open && setEditing(null)}
      >
        {editing && (
          <AccessForm
            member={editing === "new" ? undefined : editing}
            channels={channelList}
            onDone={() => setEditing(null)}
          />
        )}
      </Drawer>
    </Container>
  )
}

const AccessBadges = ({
  member,
  channels,
}: {
  member: StaffMember
  channels: Channel[]
}) => {
  if (member.full_access) {
    return (
      <Badge size="2xsmall" color="green">
        All channels, full access
      </Badge>
    )
  }
  const own = channels.filter((c) => member.sales_channel_ids.includes(c.id))
  if (!own.length) {
    return (
      <Badge size="2xsmall" color="orange">
        None
      </Badge>
    )
  }
  return (
    <div className="flex flex-wrap gap-1 py-2">
      {own.map((channel) => (
        <Badge key={channel.id} size="2xsmall">
          {channel.name}
        </Badge>
      ))}
    </div>
  )
}

const AccessForm = ({
  member,
  channels,
  onDone,
}: {
  member?: StaffMember
  channels: Channel[]
  onDone: () => void
}) => {
  const client = useQueryClient()
  const [email, setEmail] = useState(member?.email ?? "")
  const [full, setFull] = useState(member?.full_access ?? false)
  const [selected, setSelected] = useState(member?.sales_channel_ids ?? [])

  const save = useMutation({
    mutationFn: () =>
      adminFetch("staff-access", {
        email,
        full_access: full,
        // Leaves out channels that have been deleted since.
        sales_channel_ids: full
          ? []
          : channels.map((c) => c.id).filter((id) => selected.includes(id)),
      }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["staff-access"] })
      toast.success("Access saved")
      onDone()
    },
    onError: (error) => toast.error(error.message),
  })

  return (
    <Drawer.Content>
      <Drawer.Header>
        <Drawer.Title>{member ? member.email : "Add by email"}</Drawer.Title>
        <Drawer.Description>
          {member
            ? "Changes apply straight away."
            : "Set access before you invite someone. Send the invite itself from Users."}
        </Drawer.Description>
      </Drawer.Header>
      <form
        className="flex flex-1 flex-col"
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate()
        }}
      >
        <Drawer.Body className="flex flex-1 flex-col gap-6">
          {!member && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="staff-email">Email</Label>
              <Input
                id="staff-email"
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
          )}
          <RadioGroup
            value={full ? "full" : "channels"}
            onValueChange={(value) => setFull(value === "full")}
          >
            <RadioGroup.ChoiceBox
              value="channels"
              label="Limited to channels"
              description="Sees and manages orders of the channels below."
            />
            <RadioGroup.ChoiceBox
              value="full"
              label="Full access"
              description="Everything in every channel, including staff access."
            />
          </RadioGroup>
          {!full && (
            <fieldset className="flex flex-col gap-3">
              <legend className="txt-compact-small-plus mb-3">Channels</legend>
              {channels.map((channel) => (
                <div key={channel.id} className="flex items-center gap-2">
                  <Checkbox
                    id={channel.id}
                    checked={selected.includes(channel.id)}
                    onCheckedChange={(checked) =>
                      setSelected((ids) =>
                        checked
                          ? [...ids, channel.id]
                          : ids.filter((id) => id !== channel.id)
                      )
                    }
                  />
                  <Label htmlFor={channel.id}>{channel.name}</Label>
                </div>
              ))}
              {!selected.length && (
                <Text size="small" className="text-ui-fg-subtle">
                  Without a channel they see no orders.
                </Text>
              )}
            </fieldset>
          )}
        </Drawer.Body>
        <Drawer.Footer>
          <Drawer.Close asChild>
            <Button type="button" size="small" variant="secondary">
              Cancel
            </Button>
          </Drawer.Close>
          <Button type="submit" size="small" isLoading={save.isPending}>
            Save
          </Button>
        </Drawer.Footer>
      </form>
    </Drawer.Content>
  )
}

export const config = defineRouteConfig({ label: "Staff access" })

export default StaffAccessPage
