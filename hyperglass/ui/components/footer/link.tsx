import { Button } from '@chakra-ui/react';

import type { ButtonProps } from '@chakra-ui/react';

interface FooterLinkProps extends ButtonProps {
  href: string;
  title: string;
  /** Shown after the title. */
  icon?: React.ReactNode;
}

export const FooterLink = (props: FooterLinkProps): JSX.Element => {
  const { title, href, icon, ...rest } = props;
  return (
    <Button asChild size={{ base: 'xs', lg: 'sm' }} variant="ghost" {...rest}>
      <a href={href} target="_blank" rel="noopener noreferrer" aria-label={title} title={title}>
        {title}
        {icon}
      </a>
    </Button>
  );
};
