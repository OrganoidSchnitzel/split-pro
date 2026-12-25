import { zodResolver } from '@hookform/resolvers/zod';
import { signIn } from 'next-auth/react';
import { type TFunction, useTranslation } from 'next-i18next';
import React from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';

import { Button } from '~/components/ui/button';
import { Form, FormControl, FormField, FormItem, FormMessage } from '~/components/ui/form';
import { Input } from '~/components/ui/input';

const localSignInSchema = (t: TFunction) =>
  z.object({
    email: z
      .string()
      .trim()
      .email({ message: t('errors.valid_email') }),
    name: z.string().trim().max(100),
  });

type LocalSignInValues = z.infer<ReturnType<typeof localSignInSchema>>;

interface LocalSignInFormProps {
  providerId: string;
  callbackUrl?: string;
}

/** Passwordless sign-in, only rendered when the server offers it (ENABLE_LOCAL_AUTH). */
export const LocalSignInForm: React.FC<LocalSignInFormProps> = ({ providerId, callbackUrl }) => {
  const { t } = useTranslation();
  const form = useForm<LocalSignInValues>({
    resolver: zodResolver(localSignInSchema(t)),
    defaultValues: { email: '', name: '' },
  });

  const onSubmit = async ({ email, name }: LocalSignInValues) => {
    try {
      const result = await signIn(providerId, { email, name, callbackUrl, redirect: false });
      if (result?.ok && result.url) {
        window.location.assign(result.url);
        return;
      }
      toast.error(
        'SignupDisabled' === result?.error
          ? t('errors.signup_disabled')
          : t('errors.signin_failed'),
      );
    } catch (error) {
      console.error('Error during local sign-in:', error);
      toast.error(t('errors.signin_failed'));
    }
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormControl>
                <Input
                  placeholder={t('auth.email_placeholder')}
                  aria-label={t('auth.email_placeholder')}
                  className="w-[300px] text-lg"
                  type="email"
                  autoComplete="email"
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormControl>
                <Input
                  placeholder={t('auth.local_name_placeholder')}
                  aria-label={t('auth.local_name_placeholder')}
                  className="w-[300px]"
                  autoComplete="name"
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button
          className="w-[300px] bg-white hover:bg-gray-100 focus:bg-gray-100"
          type="submit"
          disabled={form.formState.isSubmitting}
        >
          {t('auth.local_sign_in')}
        </Button>
      </form>
    </Form>
  );
};
