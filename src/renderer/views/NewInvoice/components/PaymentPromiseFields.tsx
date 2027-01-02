import type { FC } from 'react';
import type { UseFormReturn } from 'react-hook-form';
import { toNumber } from 'lodash';
import type { Invoice } from 'types';
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from 'renderer/shad/ui/form';
import { Input } from 'renderer/shad/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'renderer/shad/ui/select';

interface PaymentPromiseFieldsProps {
  form: UseFormReturn<Invoice>;
}

/** optional sale-order promise: how long the customer or agent said they would take to pay */
export const PaymentPromiseFields: FC<PaymentPromiseFieldsProps> = ({
  form,
}: PaymentPromiseFieldsProps) => (
  <div className="col-span-2 grid grid-cols-2 gap-3 sm:max-w-md">
    <FormField
      control={form.control}
      name="paymentPromiseCount"
      render={({ field }) => (
        <FormItem labelPosition="top" className="min-w-0 space-y-1.5">
          <FormLabel className="text-base">Will pay in</FormLabel>
          <FormControl>
            <Input
              type="number"
              min={1}
              step={1}
              placeholder="Optional"
              className="w-full"
              value={field.value ?? ''}
              onChange={(event) => {
                const raw = event.target.value;
                field.onChange(raw === '' ? undefined : toNumber(raw));
              }}
              onBlur={field.onBlur}
              name={field.name}
              ref={field.ref}
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
    <FormField
      control={form.control}
      name="paymentPromiseUnit"
      render={({ field }) => (
        <FormItem labelPosition="top" className="min-w-0 space-y-1.5">
          <FormLabel className="text-base">Unit</FormLabel>
          <Select
            value={field.value || undefined}
            onValueChange={(value) =>
              field.onChange(value === 'none' ? undefined : value)
            }
          >
            <FormControl>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Unit" />
              </SelectTrigger>
            </FormControl>
            <SelectContent>
              <SelectItem value="none">None</SelectItem>
              <SelectItem value="day">Days</SelectItem>
              <SelectItem value="week">Weeks</SelectItem>
              <SelectItem value="month">Months</SelectItem>
            </SelectContent>
          </Select>
          <FormMessage />
        </FormItem>
      )}
    />
  </div>
);
