import * as cdk from 'aws-cdk-lib';
import * as ecr from 'aws-cdk-lib/aws-ecr';
import { Construct } from 'constructs';
import { EcrStackBase, EcrStackBaseProps } from '@nagiyu/infra-common';

export interface EcrStackProps extends cdk.StackProps {
  environment: string;
}

export class EcrStack extends EcrStackBase {
  constructor(scope: Construct, id: string, props: EcrStackProps) {
    const { environment, ...stackProps } = props;

    const baseProps: EcrStackBaseProps = {
      ...stackProps,
      serviceName: 'share-together',
      environment: environment as 'dev' | 'prod',
    };

    super(scope, id, baseProps);

    // dev はスタックを消すときに資材も消す。イメージが残っていると、リポジトリの削除が失敗する。
    // 基底のスタックはこの設定を受け取らないので、リポジトリの CloudFormation のリソースに直に付ける。prod のテンプレートは変えない
    if (environment !== 'prod') {
      (this.repository.node.defaultChild as ecr.CfnRepository).emptyOnDelete = true;
    }
  }
}
