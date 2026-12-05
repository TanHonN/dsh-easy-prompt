// Compile as a package consumer, not via a relative import of the source.
import { apply, inject } from 'dsh-smarter-prompt/client'

const services: string[] = inject
apply({ slots: { inject() {}, register() {} }, effect() {} })
// @ts-expect-error A missing declaration must not silently degrade apply() to any.
apply({})
void services
