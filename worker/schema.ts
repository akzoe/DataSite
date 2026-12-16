import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core'

const id = () => text('id').primaryKey()
const time = (column: string) => integer(column, { mode: 'timestamp_ms' })
const dates = () => ({
  createdAt: time('created_at').notNull(),
  updatedAt: time('updated_at').notNull(),
})

export const user = sqliteTable('user', {
  id: id(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
  image: text('image'),
  ...dates(),
})
const userId = () =>
  text('user_id')
    .notNull()
    .references(() => user.id)
export const session = sqliteTable('session', {
  id: id(),
  userId: userId(),
  token: text('token').notNull().unique(),
  expiresAt: time('expires_at').notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  ...dates(),
})
export const account = sqliteTable('account', {
  id: id(),
  userId: userId(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  password: text('password'),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  scope: text('scope'),
  accessTokenExpiresAt: time('access_token_expires_at'),
  refreshTokenExpiresAt: time('refresh_token_expires_at'),
  ...dates(),
})
export const verification = sqliteTable('verification', {
  id: id(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: time('expires_at').notNull(),
  ...dates(),
})
