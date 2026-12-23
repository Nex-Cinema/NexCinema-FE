import BaseModal from '../../common/BaseModal';

const Modal = ({
  isOpen,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'default',
  bodyClassName = '',
  disableClose = false,
}) => (
  <BaseModal
    isOpen={isOpen}
    onClose={onClose}
    title={title}
    description={description}
    footer={footer}
    size={size}
    bodyClassName={bodyClassName}
    disableClose={disableClose}
    layerClassName="admin-modal-layer max-md:p-0"
    panelClassName="max-md:max-w-none max-md:max-h-dvh max-md:min-h-dvh max-md:rounded-none max-md:border-0"
  >
    {children}
  </BaseModal>
);

export default Modal;
